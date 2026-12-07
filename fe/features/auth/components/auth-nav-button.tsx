'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, RefreshCw, UserRound, WifiOff } from 'lucide-react';

import { authSessionController, isLogoutPending } from '../services/auth-session.controller';
import { useAuthStore } from '../stores/auth.store';
import { toast } from '@/components/shared/toast';
import { UserAvatar } from './user-avatar';

function getUserInitials(name?: string | null): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AuthNavButton() {
  const router = useRouter();
  const dropdownRef = useRef<HTMLDivElement>(null);

  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  const [open, setOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  async function handleManualRetry() {
    if (isRetrying) {
      return;
    }
    setIsRetrying(true);
    try {
      const result = await authSessionController.manualRetry();
      if (result.status === 'anonymous') {
        router.replace('/dang-nhap/');
        router.refresh();
      }
    } finally {
      setIsRetrying(false);
    }
  }

  async function handleLogout() {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);
    setLogoutError(null);

    try {
      const result = await authSessionController.logout();
      setOpen(false);
      if (result === 'success') {
        toast.success('Đã đăng xuất thành công.');
        router.replace('/');
      } else {
        setLogoutError('Không thể đăng xuất lúc này. Vui lòng thử lại.');
      }
    } catch {
      setLogoutError('Không thể đăng xuất lúc này. Vui lòng thử lại.');
    } finally {
      setIsLoggingOut(false);
    }
  }

  function handleOpenLogin() {
    const params = new URLSearchParams(window.location.search);
    params.set('auth', 'login');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }

  // 1. Loading state: render skeleton/placeholder cố định kích thước
  if (status === 'loading') {
    return (
      <div
        className="flex h-10 items-center gap-2 px-2"
        aria-label="Đang kiểm tra phiên đăng nhập"
      >
        <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-white/20" />
        <div className="hidden h-4 w-20 animate-pulse rounded bg-white/20 lg:block" />
      </div>
    );
  }

  // 2. Anonymous state: click Đăng nhập -> mở AuthModal (?auth=login)
  if (status === 'anonymous') {
    return (
      <button
        type="button"
        onClick={handleOpenLogin}
        className="flex h-10 items-center gap-2 rounded-[2px] border border-white/40 bg-white/10 px-3 text-sm font-semibold text-white transition hover:bg-white hover:text-vnx-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white shadow-xs"
        aria-label="Đăng nhập hoặc đăng ký tài khoản"
        aria-haspopup="dialog"
      >
        <UserRound className="h-4 w-4" />
        <span className="hidden sm:inline">Đăng nhập / Đăng ký</span>
      </button>
    );
  }

  // 3. Unavailable state with last-known user: giữ avatar + last-known user để UI continuity
  if (status === 'unavailable' && user) {
    const pendingLogout = isLogoutPending();

    return (
      <div className="flex items-center gap-1 sm:gap-2">
        <div
          className="flex h-10 items-center gap-2 px-1 text-sm font-bold text-white/85"
          title={
            pendingLogout
              ? "Yêu cầu đăng xuất chưa hoàn tất do mất kết nối - Bấm 'Thử lại' để hoàn tất"
              : "Mất kết nối máy chủ - Bấm 'Thử lại' để đồng bộ"
          }
        >
          <div className="relative">
            {user.avatar ? (
              <UserAvatar
                src={user.avatar}
                alt={user.fullName}
                size={32}
                className="h-8 w-8 rounded-full object-cover shrink-0 opacity-90 ring-1 ring-white/40"
              />
            ) : (
              <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-tr from-sky-400 to-blue-600 text-xs font-bold text-white shadow-sm shrink-0 opacity-90 tracking-tight">
                {getUserInitials(user.fullName)}
              </span>
            )}
            <span
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-vnx-primary bg-amber-400"
              title={pendingLogout ? "Đăng xuất chưa hoàn tất" : "Mất kết nối"}
            />
          </div>
          <span className="max-w-24 truncate hidden lg:inline text-white/90">
            {user.fullName}
          </span>
          <WifiOff className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-label="Mất kết nối" />
        </div>

        <button
          type="button"
          onClick={handleManualRetry}
          disabled={isRetrying}
          className="flex h-8 items-center gap-1 rounded-[2px] bg-white/15 px-2 text-xs font-semibold text-white transition hover:bg-white/25 disabled:opacity-60 cursor-pointer"
          title={pendingLogout ? "Thử đăng xuất lại" : "Thử lại kết nối xác thực"}
          aria-label={pendingLogout ? "Thử đăng xuất lại" : "Thử lại kết nối xác thực"}
        >
          <RefreshCw className={`h-3 w-3 shrink-0 ${isRetrying ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">
            {isRetrying
              ? (pendingLogout ? 'Đang đăng xuất...' : 'Đang thử...')
              : (pendingLogout ? 'Đăng xuất lại' : 'Thử lại')}
          </span>
        </button>
      </div>
    );
  }

  // 4. Unavailable state without user: hiển thị trạng thái mất kết nối + nút Thử lại (không hiển thị như đã logout)
  if (status === 'unavailable' && !user) {
    const pendingLogout = isLogoutPending();

    return (
      <div className="flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={handleManualRetry}
          disabled={isRetrying}
          className="flex h-10 items-center gap-1.5 rounded-[2px] px-2.5 text-xs font-bold text-amber-200 transition hover:bg-white/10 hover:text-white cursor-pointer"
          title={
            pendingLogout
              ? "Yêu cầu đăng xuất chưa hoàn tất do mất kết nối. Bấm để thử lại."
              : "Không thể kết nối đến máy chủ. Nhấn để thử lại."
          }
          aria-label={pendingLogout ? "Thử đăng xuất lại" : "Thử kết nối lại máy chủ"}
        >
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isRetrying ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">
            {isRetrying
              ? (pendingLogout ? 'Đang đăng xuất...' : 'Đang kết nối...')
              : (pendingLogout ? 'Đăng xuất chưa xong • Thử lại' : 'Mất kết nối • Thử lại')}
          </span>
          <span className="sm:hidden">{isRetrying ? 'Đang thử...' : 'Thử lại'}</span>
        </button>
      </div>
    );
  }

  // 5. Authenticated state: render avatar + user.fullName, dropdown tài khoản, action Logout
  if (!user) {
    return (
        <button
          type="button"
          onClick={handleOpenLogin}
          className="flex h-10 items-center gap-2 rounded-[2px] border border-white/40 bg-white/10 px-3 text-sm font-semibold text-white transition hover:bg-white hover:text-vnx-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white shadow-xs"
        aria-label="Đăng nhập hoặc đăng ký tài khoản"
        aria-haspopup="dialog"
      >
        <UserRound className="h-4 w-4" />
        <span>Đăng nhập / Đăng ký</span>
      </button>
    );
  }

  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        className="flex h-10 items-center gap-2 px-2 text-sm font-bold text-white transition hover:bg-white/10 hover:text-emerald-100 cursor-pointer"
        aria-expanded={open}
        aria-controls="auth-account-dropdown"
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
      >
        {user.avatar ? (
          <UserAvatar
            src={user.avatar}
            alt={user.fullName}
            size={32}
            className="h-8 w-8 rounded-full object-cover shrink-0 ring-2 ring-white/40"
          />
        ) : (
          <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-tr from-sky-400 to-blue-600 text-xs font-bold text-white shadow-sm shrink-0 ring-2 ring-white/40 tracking-tight">
            {getUserInitials(user.fullName)}
          </span>
        )}
        <span className="max-w-28 truncate hidden lg:inline">{user.fullName}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-200 hidden lg:inline ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <div
        id="auth-account-dropdown"
        aria-hidden={!open}
        inert={!open}
        data-open={open}
        className={`dropdown-curtain absolute right-0 top-full z-50 mt-2 w-[min(15rem,calc(100vw-1rem))] rounded-[4px] border border-slate-200 bg-white p-2 shadow-xl ${open ? "" : "pointer-events-none"}`}
      >
          <div className="flex items-center gap-3 border-b border-slate-100 px-3 py-3">
            {user.avatar ? (
              <UserAvatar
                src={user.avatar}
                alt={user.fullName}
                size={40}
                className="h-10 w-10 rounded-full object-cover shrink-0 ring-1 ring-slate-200"
              />
            ) : (
              <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-tr from-sky-400 to-blue-600 text-sm font-bold text-white shadow-sm shrink-0 tracking-tight">
                {getUserInitials(user.fullName)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900">
                {user.fullName}
              </p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
              {user.role === 'ADMIN' ? (
                <span className="mt-0.5 inline-block rounded bg-blue-100 px-1.5 py-0.5 text-xs font-bold text-blue-800">
                  Quản trị viên
                </span>
              ) : null}
            </div>
          </div>

          <div className="py-1">
            {user.role === 'ADMIN' ? (
              <Link
                href="/admin"
                className="block rounded-[2px] px-3 py-2 text-sm text-vnx-primary font-bold hover:bg-slate-50 border-b border-slate-100"
                onClick={() => setOpen(false)}
              >
                Trang quản trị (Admin)
              </Link>
            ) : null}

            <Link
              href="/tai-khoan/?tab=profile"
              className="block rounded-[2px] px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
              onClick={() => setOpen(false)}
            >
              Thông tin tài khoản
            </Link>

            <Link
              href="/tai-khoan/?tab=orders"
              className="block rounded-[2px] px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
              onClick={() => setOpen(false)}
            >
              Đơn hàng của tôi
            </Link>

            <Link
              href="/tai-khoan/?tab=favorites"
              className="block rounded-[2px] px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
              onClick={() => setOpen(false)}
            >
              Sản phẩm yêu thích
            </Link>

            <Link
              href="/tai-khoan/?tab=security"
              className="block rounded-[2px] px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 font-medium"
              onClick={() => setOpen(false)}
            >
              Đổi mật khẩu
            </Link>
          </div>

          <div className="border-t border-slate-100 pt-1">
            <button
              type="button"
              className="block w-full rounded-[2px] px-3 py-2 text-left text-sm font-bold text-red-600 hover:bg-red-50 disabled:opacity-60 cursor-pointer transition"
              disabled={isLoggingOut}
              onClick={handleLogout}
            >
              {isLoggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
            </button>

            {logoutError ? (
              <p className="px-3 py-2 text-xs font-medium text-red-600" role="alert">
                {logoutError}
              </p>
            ) : null}
          </div>
      </div>
    </div>
  );
}
