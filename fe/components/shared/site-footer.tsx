import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, BookOpen, Cpu, Laptop, Monitor, PackageSearch, Search, Waypoints } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PntechWordmark } from "@/components/shared/pntech-wordmark";
import { PolicyStrip } from "./policy-strip";
import { FooterComparisonLink } from "./footer-comparison-link";

export function SiteFooter() {
  return (
    <>
      <PolicyStrip />
      <footer id="footer" className="border-t border-slate-200 bg-white text-slate-700">
        <div className="mx-auto grid max-w-[1320px] gap-9 px-4 py-11 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.35fr_1fr_1fr_1fr] lg:gap-12 lg:px-0 lg:py-14">
          <div>
            <Link href="/" aria-label="PNTECH - Trang chủ" className="inline-flex rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3f594a]">
              <PntechWordmark className="text-[34px] font-black leading-none tracking-[-0.065em]" />
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-6 text-slate-600">
              Khám phá thiết bị, đối chiếu thông số và xây dựng cấu hình phù hợp trong một trải nghiệm mua sắm liền mạch.
            </p>
            <div className="mt-5 flex items-start gap-3 border-t border-slate-200 pt-4">
              <Waypoints className="mt-0.5 h-4 w-4 shrink-0 text-[#638c2e]" aria-hidden="true" />
              <p className="text-xs leading-5 text-slate-500">Từ nhu cầu sử dụng đến lựa chọn công nghệ vừa vặn với bạn.</p>
            </div>
          </div>

          <FooterColumn
            title="Danh mục sản phẩm"
            note="Tìm nhanh theo nhóm thiết bị."
            items={[
              { label: "Laptop", href: "/san-pham/?category=laptop", Icon: Laptop },
              { label: "Máy tính để bàn", href: "/san-pham/?category=pc-may-tinh-de-ban", Icon: Cpu },
              { label: "Màn hình", href: "/san-pham/?category=man-hinh", Icon: Monitor },
              { label: "Linh kiện máy tính", href: "/san-pham/?category=linh-kien-may-tinh", Icon: Cpu },
            ]}
          />

          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">Công cụ & kiến thức</h2>
            <p className="mt-2 text-xs leading-5 text-slate-500">So sánh lựa chọn và đọc thêm trước khi quyết định.</p>
            <ul className="mt-4 space-y-3 text-sm text-slate-600">
              <li><FooterLink href="/lap-rap-pc/" icon={<Cpu className="h-4 w-4" />}>Xây dựng cấu hình PC</FooterLink></li>
              <li><FooterComparisonLink /></li>
              <li><FooterLink href="/bai-viet/" icon={<BookOpen className="h-4 w-4" />}>Bài viết hướng dẫn</FooterLink></li>
            </ul>
          </div>

          <FooterColumn
            title="Trải nghiệm PNTECH"
            note="Tiếp tục hành trình mua sắm."
            items={[
              { label: "Khám phá toàn bộ sản phẩm", href: "/san-pham/", Icon: PackageSearch },
              { label: "Tra cứu đơn hàng", href: "/tra-cuu-don/", Icon: Search },
              { label: "Về PNTECH", href: "/ve-chung-toi/", Icon: Waypoints },
            ]}
          />
        </div>

        <div className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-[1320px] px-4 py-5 text-center text-xs leading-6 text-slate-500 sm:px-6 lg:px-0">
            <p>© {new Date().getFullYear()} PNTECH · Chọn thiết bị phù hợp, dùng công nghệ hiệu quả.</p>
          </div>
        </div>
      </footer>
    </>
  );
}

function FooterColumn({
  title,
  note,
  items,
}: {
  title: string;
  note: string;
  items: { label: string; href: string; Icon: LucideIcon }[];
}) {
  return (
    <div>
      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">{title}</h2>
      <p className="mt-2 text-xs leading-5 text-slate-500">{note}</p>
      <ul className="mt-4 space-y-3 text-sm text-slate-600">
        {items.map(({ label, href, Icon }) => (
          <li key={label}><FooterLink href={href} icon={<Icon className="h-4 w-4" />}>{label}</FooterLink></li>
        ))}
      </ul>
    </div>
  );
}

function FooterLink({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Link className="group/link inline-flex items-center gap-2 transition-colors hover:text-[#557d1e]" href={href}>
      <span className="text-[#788574] transition-colors group-hover/link:text-[#557d1e]" aria-hidden="true">{icon}</span>
      <span>{children}</span>
      <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-all group-hover/link:translate-x-0.5 group-hover/link:opacity-100" aria-hidden="true" />
    </Link>
  );
}
