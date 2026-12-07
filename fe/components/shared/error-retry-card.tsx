"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw, ArrowLeft, Home } from "lucide-react";

export function ErrorRetryCard({
  title = "Không thể tải dữ liệu",
  message = "Đã xảy ra lỗi khi kết nối tới máy chủ. Vui lòng kiểm tra lại đường truyền mạng hoặc thử lại sau.",
  backHref = "/san-pham/",
  backLabel = "Về danh mục sản phẩm",
}: {
  title?: string;
  message?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-amber-50 text-amber-600 shadow-sm border border-amber-200">
        <AlertTriangle className="h-10 w-10" />
      </div>
      <h2 className="text-xl font-bold text-slate-800 sm:text-2xl">{title}</h2>
      <p className="mt-3 text-sm text-slate-600 leading-relaxed">{message}</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-2 rounded-lg bg-vnx-primary px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-vnx-primary-hover transition cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" /> Thử lại
        </button>
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          <ArrowLeft className="h-4 w-4" /> {backLabel}
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg border border-transparent px-4 py-2.5 text-sm font-semibold text-slate-500 hover:text-slate-800 transition"
        >
          <Home className="h-4 w-4" /> Trang chủ
        </Link>
      </div>
    </div>
  );
}
