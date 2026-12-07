"use client";

import { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { BackToTop } from "@/components/shared/back-to-top";
import { CartDrawer } from "@/components/shared/cart-drawer";
import { ProductComparisonOverlay } from "@/components/shared/product-comparison-overlay";
import { FloatingContact } from "@/components/shared/floating-contact";
import SiteContainer from "@/components/shared/site-container";
import { SiteFooter } from "@/components/shared/site-footer";
import { SiteHeader } from "@/components/shared/site-header";
import type { NavigationCategory } from "@/lib/api/categories";
import type { ApiFacets } from "@/lib/api/products";

export function ApplicationShell({
  children,
  categories,
  comparisonProductTypes,
}: {
  children: ReactNode;
  categories: NavigationCategory[];
  comparisonProductTypes: ApiFacets["productTypes"];
}) {
  const pathname = usePathname();

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return <>{children}</>;
  }

  return (
    <>
      <SiteContainer>
        <SiteHeader categories={categories} />
        {children}
        <SiteFooter />
      </SiteContainer>
      <BackToTop />
      <FloatingContact />
      <CartDrawer />
      <ProductComparisonOverlay productTypes={comparisonProductTypes} />
    </>
  );
}
