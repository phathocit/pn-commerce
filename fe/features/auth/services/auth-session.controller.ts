'use client';

import { authApi } from '../api/auth.api';
import { useAuthStore } from '../stores/auth.store';
import {
  getActiveRefreshPromise,
  silentRefreshToken,
  type RefreshResult,
} from '@/lib/http/auth-refresh';

const LOGOUT_PENDING_KEY = 'vnx:logout-pending';

function getLogoutPending(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(LOGOUT_PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

function setLogoutPending(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOGOUT_PENDING_KEY, '1');
  } catch {
    // ignore
  }
}

function clearLogoutPending(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LOGOUT_PENDING_KEY);
  } catch {
    // ignore
  }
}

export function isLogoutPending(): boolean {
  return getLogoutPending();
}

class AuthSessionController {
  private bootstrapPromise: Promise<RefreshResult> | null = null;
  private bootstrapCompleted = false;

  private retryCount = 0;
  private retryTimerId: ReturnType<typeof setTimeout> | null = null;
  private isMutationInFlight = false;

  private listenersAttached = false;
  private boundOnlineHandler = () => this.handleOnline();
  private boundVisibilityHandler = () => this.handleVisibilityChange();

  /**
   * Khởi động runtime session controller (chỉ chạy bootstrap một lần duy nhất per runtime)
   */
  start(): Promise<RefreshResult> {
    this.attachListeners();
    return this.bootstrapOnce();
  }

  /**
   * Bootstrap session một lần duy nhất trong toàn bộ lifecycle của runtime
   */
  bootstrapOnce(): Promise<RefreshResult> {
    if (this.bootstrapCompleted) {
      const state = useAuthStore.getState();
      if (state.status === 'authenticated' && state.accessToken) {
        return Promise.resolve({
          status: 'authenticated',
          accessToken: state.accessToken,
          user: state.user ?? undefined,
        });
      }
      if (state.status === 'anonymous') {
        return Promise.resolve({ status: 'anonymous' });
      }
      return Promise.resolve({ status: 'unavailable', reason: 'network' });
    }

    if (this.bootstrapPromise) {
      return this.bootstrapPromise;
    }

    this.bootstrapPromise = (async () => {
      try {
        // Kiểm tra tombstone vnx:logout-pending trước bootstrap refresh
        if (getLogoutPending()) {
          // KHÔNG POST /auth/refresh -> POST /auth/logout trước
          try {
            await authApi.logout();
            clearLogoutPending();
            useAuthStore.getState().setAnonymous();
            return { status: 'anonymous' };
          } catch {
            // Giữ tombstone -> status = unavailable
            useAuthStore.getState().setUnavailable();
            return { status: 'unavailable', reason: 'network' };
          }
        }

        const result = await silentRefreshToken();
        this.handleRefreshResult(result);
        return result;
      } finally {
        this.bootstrapCompleted = true;
      }
    })();

    return this.bootstrapPromise;
  }

  /**
   * Dọn dẹp listener và timer khi component unmount (an toàn với Strict Mode)
   * Tuyệt đối không hủy shared refreshPromise và không gọi logout
   */
  cleanupListeners(): void {
    if (typeof window === 'undefined') {
      return;
    }

    this.cancelRetryTimer();
    window.removeEventListener('online', this.boundOnlineHandler);
    document.removeEventListener(
      'visibilitychange',
      this.boundVisibilityHandler,
    );
    this.listenersAttached = false;
  }

  /**
   * Manual retry được người dùng kích hoạt chủ động khi giao diện ở trạng thái unavailable
   */
  async manualRetry(): Promise<RefreshResult> {
    if (this.isMutationInFlight) {
      return { status: 'unavailable', reason: 'network' };
    }

    // Nếu đang có pending logout, Retry ở đây chính là Retry Logout!
    if (getLogoutPending()) {
      const logoutResult = await this.logout();
      if (logoutResult === 'success') {
        return { status: 'anonymous' };
      }
      return { status: 'unavailable', reason: 'network' };
    }

    this.cancelRetryTimer();
    const result = await silentRefreshToken();
    this.handleRefreshResult(result);
    return result;
  }

  /**
   * Cổng bảo vệ cho các thao tác yêu cầu xác thực (Protected Actions / Requests)
   */
  async ensureAuthenticated(): Promise<RefreshResult> {
    // Nếu có logout pending -> NO protected action, NO reverify
    if (getLogoutPending()) {
      return { status: 'unavailable', reason: 'network' };
    }

    // 1. Chờ auth bootstrap hoàn tất
    if (!this.bootstrapCompleted) {
      await this.bootstrapOnce();
    }

    // 2. Lấy accessToken hiện tại từ useAuthStore
    const state = useAuthStore.getState();
    if (state.status === 'authenticated' && state.accessToken) {
      return {
        status: 'authenticated',
        accessToken: state.accessToken,
        user: state.user ?? undefined,
      };
    }

    // 3. Nếu chưa có accessToken, phục hồi phiên bằng cơ chế refresh hiện tại trước khi gửi request
    const result = await silentRefreshToken();
    this.handleRefreshResult(result);
    return result;
  }

  /**
   * Thực hiện Logout theo canonical specs
   */
  async logout(): Promise<'success' | 'unavailable'> {
    this.cancelRetryTimer();

    // 1. acquire session-mutation coordination
    this.isMutationInFlight = true;

    try {
      // 2. await active bootstrapPromise / refreshPromise
      if (this.bootstrapPromise) {
        await this.bootstrapPromise;
      }
      const activeRefresh = getActiveRefreshPromise();
      if (activeRefresh) {
        await activeRefresh;
      }

      // 3. POST /api/v1/auth/logout (credentials: include, skipAuthRefresh: true)
      await authApi.logout();

      // 4. Logout success
      clearLogoutPending();
      useAuthStore.getState().setAnonymous();
      this.retryCount = 0;
      return 'success';
    } catch {
      // 5. Logout transient failure (network / timeout / 429 / 5xx)
      setLogoutPending();
      useAuthStore.getState().setUnavailable();
      return 'unavailable';
    } finally {
      this.isMutationInFlight = false;
    }
  }

  /**
   * Điều phối trước khi submit form đăng nhập (Local hoặc Google)
   */
  async beforeLoginSubmit(): Promise<'proceed' | 'already_authenticated'> {
    this.cancelRetryTimer();

    // Nếu đang có pending logout -> cố gắng hoàn tất logout trước, NO login song song
    if (getLogoutPending()) {
      const logoutResult = await this.logout();
      if (logoutResult !== 'success') {
        throw new Error('Đang có yêu cầu đăng xuất chưa hoàn tất do mất kết nối. Vui lòng thử lại sau.');
      }
    }

    // Await bootstrap nếu đang chạy
    if (this.bootstrapPromise) {
      await this.bootstrapPromise;
    }

    // Await refresh đang in-flight nếu có
    const activeRefresh = getActiveRefreshPromise();
    if (activeRefresh) {
      await activeRefresh;
    }

    // Nếu bootstrap vừa xong và đã authenticated -> không submit lại
    if (useAuthStore.getState().status === 'authenticated') {
      return 'already_authenticated';
    }

    this.isMutationInFlight = true;
    return 'proceed';
  }

  /**
   * Được gọi sau khi hoàn tất hoặc thất bại quá trình login
   */
  afterLoginSettled(): void {
    this.isMutationInFlight = false;
    this.cancelRetryTimer();
    this.retryCount = 0;
  }

  /**
   * Điều phối trước khi submit Change Password (session mutation)
   */
  async beforeChangePasswordSubmit(): Promise<void> {
    this.cancelRetryTimer();

    // Nếu đang có pending logout -> không cho change password
    if (getLogoutPending()) {
      throw new Error(
        'Đang có yêu cầu đăng xuất chưa hoàn tất do mất kết nối. Vui lòng thử lại sau.',
      );
    }

    // Await bootstrap nếu đang chạy
    if (this.bootstrapPromise) {
      await this.bootstrapPromise;
    }

    // Await refresh đang in-flight nếu có
    const activeRefresh = getActiveRefreshPromise();
    if (activeRefresh) {
      await activeRefresh;
    }

    // Acquire session mutation lock
    this.isMutationInFlight = true;
  }

  /**
   * Được gọi sau khi Change Password hoàn tất hoặc thất bại
   */
  afterChangePasswordSettled(): void {
    this.isMutationInFlight = false;
    this.cancelRetryTimer();
  }

  // ================= Private Helpers =================

  private attachListeners(): void {
    if (typeof window === 'undefined' || this.listenersAttached) {
      return;
    }

    window.addEventListener('online', this.boundOnlineHandler);
    document.addEventListener('visibilitychange', this.boundVisibilityHandler);
    this.listenersAttached = true;
  }

  private handleOnline(): void {
    if (this.isMutationInFlight || getLogoutPending()) {
      return;
    }

    const currentStatus = useAuthStore.getState().status;
    if (currentStatus === 'unavailable') {
      void this.triggerReverify();
    }
  }

  private handleVisibilityChange(): void {
    if (
      this.isMutationInFlight ||
      getLogoutPending() ||
      typeof document === 'undefined' ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }

    const currentStatus = useAuthStore.getState().status;
    if (currentStatus === 'unavailable') {
      void this.triggerReverify();
    }
  }

  private async triggerReverify(): Promise<void> {
    this.cancelRetryTimer();
    const result = await silentRefreshToken();
    this.handleRefreshResult(result);
  }

  private handleRefreshResult(result: RefreshResult): void {
    if (result.status === 'authenticated') {
      this.cancelRetryTimer();
      this.retryCount = 0;
      return;
    }

    if (result.status === 'anonymous') {
      this.cancelRetryTimer();
      this.retryCount = 0;
      return;
    }

    if (result.status === 'unavailable') {
      this.scheduleNextRetry(result.retryAfterMs);
    }
  }

  private scheduleNextRetry(retryAfterMs?: number): void {
    if (
      this.isMutationInFlight ||
      getLogoutPending() ||
      this.retryCount >= 3
    ) {
      return;
    }

    this.cancelRetryTimer();

    // Base delays: 2s, 5s, 10s
    const baseDelays = [2000, 5000, 10000];
    const baseDelay = baseDelays[this.retryCount] ?? 10000;
    const jitter = Math.floor(Math.random() * 500); // 0 - 500ms

    let delay = baseDelay + jitter;
    if (typeof retryAfterMs === 'number' && retryAfterMs > 0) {
      delay = Math.max(delay, retryAfterMs);
    }

    this.retryCount += 1;

    this.retryTimerId = setTimeout(async () => {
      this.retryTimerId = null;
      if (this.isMutationInFlight || getLogoutPending()) {
        return;
      }
      const result = await silentRefreshToken();
      this.handleRefreshResult(result);
    }, delay);
  }

  private cancelRetryTimer(): void {
    if (this.retryTimerId !== null) {
      clearTimeout(this.retryTimerId);
      this.retryTimerId = null;
    }
  }
}

export const authSessionController = new AuthSessionController();

export function ensureAuthenticated(): Promise<RefreshResult> {
  return authSessionController.ensureAuthenticated();
}
