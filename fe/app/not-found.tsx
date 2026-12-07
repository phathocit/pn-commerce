import Link from "next/link";
import type { Metadata } from "next";
import {
  Home,
  ShoppingBag,
  Server,
  Newspaper,
  HelpCircle,
} from "lucide-react";

export const metadata: Metadata = {
  title: "404 - Không tìm thấy trang | PNTECH",
  description:
    "Trang bạn đang tìm kiếm không tồn tại hoặc đã được chuyển hướng. Khám phá các thiết bị công nghệ và giải pháp tại PNTECH.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function NotFound() {
  return (
    <main className="min-h-[80vh] bg-gradient-to-b from-slate-50 via-white to-slate-50 text-slate-800">
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8 text-center">
        {/* 404 Badge */}
        <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-vnx-primary ring-1 ring-blue-700/10">
          <HelpCircle className="h-4 w-4" />
          <span>Lỗi 404 &bull; Page Not Found</span>
        </div>

        {/* Large 404 Typography */}
        <h1 className="mt-6 text-7xl font-black tracking-tight text-slate-900 sm:text-8xl">
          <span className="bg-gradient-to-r from-blue-700 via-indigo-600 to-sky-500 bg-clip-text text-transparent">
            404
          </span>
        </h1>

        <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Trang bạn tìm kiếm hiện không tồn tại
        </h2>

        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600">
          Đường dẫn URL có thể đã bị thay đổi, xóa bỏ hoặc địa chỉ nhập vào chưa
          chính xác. Bạn có thể quay lại trang chủ hoặc khám phá các danh mục bên
          dưới:
        </p>

        {/* Action Buttons */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg bg-vnx-primary px-6 py-3 text-sm font-bold text-white shadow-md shadow-blue-500/20 hover:bg-vnx-primary-hover hover:shadow-lg transition cursor-pointer"
          >
            <Home className="h-4 w-4" />
            <span>Về trang chủ</span>
          </Link>

          <Link
            href="/san-pham/"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <ShoppingBag className="h-4 w-4 text-vnx-primary" />
            <span>Xem danh mục sản phẩm</span>
          </Link>
        </div>

        {/* Quick Navigation Cards */}
        <div className="mt-14 border-t border-slate-200/80 pt-10 text-left">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 text-center mb-6">
            Gợi ý liên kết hữu ích
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/san-pham/"
              className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-[#a8b7a1] hover:shadow-md transition"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-vnx-primary group-hover:bg-vnx-primary group-hover:text-white transition">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-vnx-primary transition">
                Thiết bị Công nghệ
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Linh kiện, máy chủ, SSD, RAM và thiết bị mạng chính hãng.
              </p>
            </Link>

            <Link
              href="/lap-rap-pc/"
              className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-[#a8b7a1] hover:shadow-md transition"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-vnx-primary group-hover:text-white transition">
                <Server className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-vnx-primary transition">
                Xây dựng PC
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Chọn linh kiện và tạo cấu hình PC phù hợp với nhu cầu của bạn.
              </p>
            </Link>

            <Link
              href="/bai-viet/"
              className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-[#a8b7a1] hover:shadow-md transition"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition">
                <Newspaper className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-emerald-600 transition">
                Tin tức & Kiến thức
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Cập nhật xu hướng công nghệ, đánh giá phần cứng và hướng dẫn.
              </p>
            </Link>

          </div>
        </div>
      </div>
    </main>
  );
}
