import { ArrowLeftRight, BookOpen, MonitorCog, PackageSearch } from "lucide-react";

const policies = [
  {
    title: "KHÁM PHÁ SẢN PHẨM",
    note: "Duyệt danh mục thiết bị công nghệ",
    icon: PackageSearch,
  },
  {
    title: "SO SÁNH LỰA CHỌN",
    note: "Xem các thông số sản phẩm cạnh nhau",
    icon: ArrowLeftRight,
  },
  {
    title: "XÂY DỰNG CẤU HÌNH",
    note: "Chọn linh kiện cho cấu hình PC",
    icon: MonitorCog,
  },
  {
    title: "NỘI DUNG HƯỚNG DẪN",
    note: "Đọc bài viết về sản phẩm và công nghệ",
    icon: BookOpen,
  },
];

export function PolicyStrip() {
  return (
    <section
      aria-label="Chính sách mua hàng"
      className="w-full bg-white py-6 border-t border-slate-100 lg:py-10"
    >
      <div className="mx-auto w-full max-w-[1320px] px-4 sm:px-6 lg:px-0">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4">
          {policies.map((policy, index) => {
            const Icon = policy.icon;
            return (
              <div
                className={`flex min-h-[84px] items-center gap-4 px-5 py-4 ${index < 3 ? "border-b border-slate-200" : ""} ${index % 2 === 0 ? "sm:border-r sm:border-slate-200" : ""} ${index < 2 ? "sm:border-b" : "sm:border-b-0"} ${index < 3 ? "lg:border-r" : "lg:border-r-0"} lg:border-b-0`}
                key={policy.title}
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[4px] bg-[#edf7dc] text-[#3f594a]">
                  <Icon className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {policy.title}
                  </h2>
                  <p className="mt-1 text-sm leading-5 text-slate-500">
                    {policy.note}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
