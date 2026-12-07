import type { HTMLAttributes, ReactNode } from "react";

type PageContainerProps = HTMLAttributes<HTMLDivElement> & { children: ReactNode };

/** Shared content width and responsive gutters for public storefront pages. */
export function PageContainer({ children, className = "", ...props }: PageContainerProps) {
  return <div className={`mx-auto w-full max-w-[1320px] px-4 sm:px-6 lg:px-0 ${className}`} {...props}>{children}</div>;
}
