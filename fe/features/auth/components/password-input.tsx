"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  error?: boolean;
};

export function PasswordInput({
  className = "",
  error,
  disabled,
  ...props
}: PasswordInputProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative flex items-center">
      <input
        type={showPassword ? "text" : "password"}
        disabled={disabled}
        className={`h-12 w-full border border-slate-300 pr-11 pl-4 font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
          error ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
        } ${className}`}
        {...props}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setShowPassword((prev) => !prev)}
        className="absolute right-0 flex h-12 w-11 items-center justify-center text-slate-400 transition hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        tabIndex={0}
      >
        {showPassword ? (
          <EyeOff className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Eye className="h-5 w-5" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
