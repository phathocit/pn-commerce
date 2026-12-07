import Link from "next/link";
import React from "react";
import { ChevronRight } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
}

export function Breadcrumb({ items }: BreadcrumbProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap text-xs text-slate-500 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:whitespace-normal sm:text-sm"
    >
      {items.map((item, index) => {
        const isLast = index === items.length - 1;

        return (
          <React.Fragment key={index}>
            {item.href && !isLast ? (
              <Link className="block max-w-[20vw] shrink-0 truncate hover:text-vnx-primary sm:max-w-none sm:whitespace-normal" href={item.href}>
                {item.label}
              </Link>
            ) : (
              <span aria-current={isLast ? "page" : undefined} className={isLast ? "min-w-0 truncate font-bold text-slate-800" : "shrink-0"}>
                {item.label}
              </span>
            )}
            {!isLast && <>
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400 sm:hidden" />
              <span aria-hidden="true" className="mx-1 hidden sm:inline">/</span>
            </>}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
