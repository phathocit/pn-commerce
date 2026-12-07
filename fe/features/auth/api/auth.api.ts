"use client";

import { browserApi } from "@/lib/http/browser-api";

import type {
  ChangePasswordDto,
  ForgotPasswordDto,
  GoogleLoginDto,
  LoginDto,
  LoginResponse,
  LogoutResponse,
  MessageResponse,
  RegisterDto,
  RegisterResponse,
  ResetPasswordDto,
  UpdateProfileDto,
  UserProfile,
} from "../types/auth.type";

export const authApi = {
  login(dto: LoginDto) {
    return browserApi<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(dto),
      skipAuth: true,
      skipAuthRefresh: true,
      cache: "no-store",
    });
  },

  register(dto: RegisterDto) {
    return browserApi<RegisterResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(dto),
      skipAuth: true,
      skipAuthRefresh: true,
      cache: "no-store",
    });
  },

  logout() {
    return browserApi<LogoutResponse>("/auth/logout", {
      method: "POST",
      skipAuth: true,
      skipAuthRefresh: true,
      cache: "no-store",
    });
  },

  getProfile() {
    return browserApi<UserProfile>("/auth/me", {
      method: "GET",
      skipAuth: false,
      skipAuthRefresh: false,
      cache: "no-store",
    });
  },

  forgotPassword(dto: ForgotPasswordDto) {
    return browserApi<MessageResponse>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify(dto),
      skipAuth: true,
      skipAuthRefresh: true,
      cache: "no-store",
    });
  },

  resetPassword(dto: ResetPasswordDto) {
    return browserApi<MessageResponse>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(dto),
      skipAuth: true,
      skipAuthRefresh: true,
      cache: "no-store",
    });
  },

  changePassword(dto: ChangePasswordDto) {
    return browserApi<MessageResponse>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(dto),
      skipAuth: false,
      skipAuthRefresh: true,
      cache: "no-store",
    });
  },

  googleLogin(dto: GoogleLoginDto) {
    return browserApi<LoginResponse>("/auth/google", {
      method: "POST",
      body: JSON.stringify(dto),
      skipAuth: true,
      skipAuthRefresh: true,
      cache: "no-store",
    });
  },

  updateProfile(dto: UpdateProfileDto) {
    return browserApi<UserProfile>("/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(dto),
      skipAuth: false,
      skipAuthRefresh: false,
      cache: "no-store",
    });
  },

  uploadAvatar(file: File) {
    const formData = new FormData();
    formData.append("avatar", file);
    return browserApi<UserProfile>("/auth/profile/avatar", {
      method: "PUT",
      body: formData,
      skipAuth: false,
      skipAuthRefresh: false,
      cache: "no-store",
    });
  },

  deleteAvatar() {
    return browserApi<UserProfile>("/auth/profile/avatar", {
      method: "DELETE",
      skipAuth: false,
      skipAuthRefresh: false,
      cache: "no-store",
    });
  },
};
