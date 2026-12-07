import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export function EmptyStatePage({
  eyebrow,
  title,
  description,
  children,
  maxWidth = "2xl",
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
  maxWidth?: "2xl" | "auth" | "md" | "lg";
}) {
  const containerWidthClass =
    maxWidth === "auth"
      ? "max-w-[480px]"
      : maxWidth === "md"
        ? "max-w-md"
        : maxWidth === "lg"
          ? "max-w-lg"
          : "max-w-2xl";

  const paddingClass = maxWidth === "auth" ? "p-6 sm:p-10" : "p-7 sm:p-10";

  return (
    <main className="bg-vnx-bg text-vnx-text">
      <section className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
        <div
          className={`mx-auto ${containerWidthClass} border border-slate-200 bg-white ${paddingClass} shadow-[0_16px_50px_rgba(15,23,42,0.08)]`}
        >
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-vnx-primary">
            {eyebrow}
          </p>
          <h1 className="mt-3 text-2xl font-bold tracking-[-0.035em] text-vnx-navy sm:text-2xl">
            {title}
          </h1>
          <p className="mt-4 leading-7 text-slate-600">{description}</p>
          {children}
          <Link
            className="mt-7 inline-flex items-center gap-2 text-sm font-bold text-vnx-primary cursor-pointer"
            href="/"
          >
            <ArrowLeft className="h-4 w-4" /> Về trang chủ
          </Link>
        </div>
      </section>
    </main>
  );
}
