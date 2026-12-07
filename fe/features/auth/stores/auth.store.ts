'use client';

import { create } from 'zustand';

import type { AuthUser } from '../types/auth.type';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'unavailable';

export type AuthState = {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;

  setAuthenticated: (accessToken: string, user: AuthUser) => void;
  setAnonymous: () => void;
  setUnavailable: () => void;
  setAuth: (accessToken: string, user: AuthUser) => void;
  clearAuth: () => void;
  setAccessToken: (accessToken: string) => void;
  setUser: (user: AuthUser) => void;
  updateUserSubset: (subset: { fullName?: string; avatar?: string | null }) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  status: 'loading',
  accessToken: null,
  user: null,

  setAuthenticated: (accessToken, user) =>
    set({
      status: 'authenticated',
      accessToken,
      user,
    }),

  setAnonymous: () =>
    set({
      status: 'anonymous',
      accessToken: null,
      user: null,
    }),

  setUnavailable: () =>
    set((state) => ({
      status: 'unavailable',
      accessToken: null,
      // Preserve last-known user for UI continuity if already known in current runtime
      user: state.user,
    })),

  setAuth: (accessToken, user) =>
    set({
      status: 'authenticated',
      accessToken,
      user,
    }),

  clearAuth: () =>
    set({
      status: 'anonymous',
      accessToken: null,
      user: null,
    }),

  setAccessToken: (accessToken) =>
    set({
      status: 'authenticated',
      accessToken,
    }),

  setUser: (user) =>
    set({
      user,
    }),

  updateUserSubset: (subset) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...subset } : null,
    })),
}));

export const selectIsAuthenticated = (state: AuthState): boolean =>
  state.status === 'authenticated';

export const selectIsLoading = (state: AuthState): boolean =>
  state.status === 'loading';

export const selectIsUnavailable = (state: AuthState): boolean =>
  state.status === 'unavailable';
