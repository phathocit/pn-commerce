"use client";

import { useState, useId, type FormEvent } from "react";
import Link from "next/link";
import { KeyRound, ShieldCheck, Loader2 } from "lucide-react";

import { ApiError } from "@/lib/http/api-error";
import { authApi } from "../api/auth.api";
import { useAuthStore } from "../stores/auth.store";
import type { UserProfile, UpdateProfileDto } from "../types/auth.type";
import { ErrorSummary } from "./error-summary";
import { toast } from "@/components/shared/toast";

type ProfileInfoFormProps = {
  profile: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
};

export function ProfileInfoForm({
  profile,
  onProfileUpdated,
}: ProfileInfoFormProps) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(profile.dateOfBirth ?? "");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const fullNameErrorId = useId();
  const phoneErrorId = useId();
  const dobErrorId = useId();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    const errors: Record<string, string> = {};
    const trimmedFullName = fullName.trim();

    if (!trimmedFullName) {
      errors.fullName = "Họ và tên không được để trống.";
    }

    const trimmedPhone = phone.trim();
    if (trimmedPhone) {
      // Basic VN phone format check: 10 digits starting with 0 or +84
      const normalizedPhone = trimmedPhone.replace(/\s+/g, "");
      if (!/^(0|\+84)[0-9]{9}$/.test(normalizedPhone)) {
        errors.phone = "Số điện thoại không hợp lệ (gồm 10 chữ số).";
      }
    }

    if (dateOfBirth) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
        errors.dateOfBirth = "Định dạng ngày sinh phải là YYYY-MM-DD.";
      } else {
        const [yearStr, monthStr, dayStr] = dateOfBirth.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        const dateObj = new Date(year, month - 1, day);
        if (
          dateObj.getFullYear() !== year ||
          dateObj.getMonth() !== month - 1 ||
          dateObj.getDate() !== day
        ) {
          errors.dateOfBirth = "Ngày sinh không phải là ngày hợp lệ trên lịch.";
        } else {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (dateObj > today) {
            errors.dateOfBirth = "Ngày sinh không được ở tương lai.";
          }
        }
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const payload: UpdateProfileDto = {
        fullName: trimmedFullName,
        phone: trimmedPhone ? trimmedPhone : null,
        dateOfBirth: dateOfBirth ? dateOfBirth : null,
      };

      const updatedProfile = await authApi.updateProfile(payload);

      // 1. Sync header subset immediately without F5
      useAuthStore.getState().updateUserSubset({
        fullName: updatedProfile.fullName,
        avatar: updatedProfile.avatar,
      });

      // 2. Notify parent
      onProfileUpdated(updatedProfile);
      toast.success("Cập nhật thông tin hồ sơ thành công.");
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "PROFILE_PHONE_ALREADY_IN_USE" || error.statusCode === 409) {
          setFieldErrors({
            phone:
              error.message ||
              "Số điện thoại này đã được sử dụng bởi tài khoản khác.",
          });
          return;
        }

        const nextApiErrors: Record<string, string> = {};
        for (const detail of error.details) {
          if (detail.field) {
            nextApiErrors[detail.field] = detail.message;
          }
        }

        if (Object.keys(nextApiErrors).length > 0) {
          setFieldErrors(nextApiErrors);
        } else {
          toast.error(error.message || "Cập nhật hồ sơ thất bại.");
        }
        return;
      }

      toast.error("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const roleLabel = profile.role === "ADMIN" ? "Quản trị viên" : "Khách hàng";

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-6 pt-2">
      {Object.keys(fieldErrors).length > 1 ? (
        <ErrorSummary errors={fieldErrors} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {/* Full Name */}
        <div className="grid gap-1.5">
          <label htmlFor="profile-fullname" className="text-sm font-bold text-slate-700">
            Họ và tên <span className="text-red-500" aria-hidden="true">*</span>
          </label>
          <input
            id="profile-fullname"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className={`h-11 border border-slate-300 px-3.5 font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] rounded-sm ${
              fieldErrors.fullName ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
            }`}
            placeholder="Nguyễn Văn A"
            aria-invalid={Boolean(fieldErrors.fullName)}
            aria-describedby={fieldErrors.fullName ? fullNameErrorId : undefined}
            disabled={isSubmitting}
          />
          {fieldErrors.fullName ? (
            <span id={fullNameErrorId} className="text-xs font-medium text-red-600" role="alert">
              {fieldErrors.fullName}
            </span>
          ) : null}
        </div>

        {/* Email - READ ONLY */}
        <div className="grid gap-1.5">
          <label htmlFor="profile-email" className="text-sm font-bold text-slate-700">
            Địa chỉ Email{" "}
            <span className="text-xs font-normal text-slate-400">(không thể thay đổi)</span>
          </label>
          <input
            id="profile-email"
            type="email"
            value={profile.email}
            disabled
            className="h-11 border border-slate-200 bg-slate-100 px-3.5 font-normal text-slate-500 cursor-not-allowed rounded-sm"
            title="Email là thông tin cố định và không thể thay đổi trong phiên bản hiện tại"
          />
        </div>

        {/* Phone */}
        <div className="grid gap-1.5">
          <label htmlFor="profile-phone" className="text-sm font-bold text-slate-700">
            Số điện thoại
          </label>
          <input
            id="profile-phone"
            type="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              if (fieldErrors.phone) {
                setFieldErrors((prev) => { const n = { ...prev }; delete n.phone; return n; });
              }
            }}
            className={`h-11 border border-slate-300 px-3.5 font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] rounded-sm ${
              fieldErrors.phone ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
            }`}
            placeholder="0987654321"
            aria-invalid={Boolean(fieldErrors.phone)}
            aria-describedby={fieldErrors.phone ? phoneErrorId : undefined}
            disabled={isSubmitting}
          />
          {fieldErrors.phone ? (
            <span id={phoneErrorId} className="text-xs font-medium text-red-600" role="alert">
              {fieldErrors.phone}
            </span>
          ) : (
            <span className="text-xs text-slate-400">Để trống nếu muốn xóa số điện thoại</span>
          )}
        </div>

        {/* Date of Birth */}
        <div className="grid gap-1.5">
          <label htmlFor="profile-dob" className="text-sm font-bold text-slate-700">
            Ngày sinh
          </label>
          <input
            id="profile-dob"
            type="date"
            value={dateOfBirth}
            onChange={(e) => {
              setDateOfBirth(e.target.value);
              if (fieldErrors.dateOfBirth) {
                setFieldErrors((prev) => { const n = { ...prev }; delete n.dateOfBirth; return n; });
              }
            }}
            className={`h-11 border border-slate-300 px-3.5 font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] rounded-sm ${
              fieldErrors.dateOfBirth ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
            }`}
            aria-invalid={Boolean(fieldErrors.dateOfBirth)}
            aria-describedby={fieldErrors.dateOfBirth ? dobErrorId : undefined}
            disabled={isSubmitting}
          />
          {fieldErrors.dateOfBirth ? (
            <span id={dobErrorId} className="text-xs font-medium text-red-600" role="alert">
              {fieldErrors.dateOfBirth}
            </span>
          ) : (
            <span className="text-xs text-slate-400">Định dạng YYYY-MM-DD</span>
          )}
        </div>
      </div>

      {/* Account metadata & Provider info */}
      <div className="grid gap-4 rounded-md border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
        <div>
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Vai trò tài khoản
          </span>
          <p className="mt-1 text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            {roleLabel}
          </p>
        </div>

        <div>
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Phương thức đăng nhập
          </span>
          <div className="mt-1 flex items-center justify-between">
            {profile.authMethod === "GOOGLE" ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <svg className="h-4 w-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.15z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.94H1.27v3.13C3.26 21.36 7.35 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.26c-.25-.72-.38-1.49-.38-2.26s.13-1.54.38-2.26V6.61H1.27C.46 8.23 0 10.06 0 12s.46 3.77 1.27 5.39l4.01-3.13z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.26 2.64 1.27 6.61l4.01 3.13c.95-2.84 3.6-4.99 6.72-4.99z"
                  />
                </svg>
                Đăng nhập bằng Google
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <KeyRound className="h-4 w-4 text-vnx-primary" />
                Mật khẩu (Tài khoản thường)
              </span>
            )}

            {/* If LOCAL: show link to change password in security tab. If GOOGLE: do NOT show Change Password */}
            {profile.authMethod === "LOCAL" ? (
              <Link
                href="/tai-khoan/?tab=security"
                className="text-xs font-bold text-vnx-primary hover:underline cursor-pointer"
              >
                Đổi mật khẩu
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-6 text-sm font-bold text-white transition hover:bg-vnx-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang cập nhật...</span>
            </>
          ) : (
            <span>Cập nhật hồ sơ</span>
          )}
        </button>
      </div>
    </form>
  );
}
