import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import { Suspense } from "react";
import { AuthInitializer } from "@/features/auth/components/auth-initializer";
import { AuthModalLoader } from "@/features/auth/components/auth-modal-loader";
import { ToastContainer } from "@/components/shared/toast";
import "./globals.css";
import { ApplicationShell } from "@/components/shared/application-shell";
import { getNavigationCategories } from "@/lib/api/categories";
import { getCachedProducts } from "@/lib/api/public-cache";
import { absoluteSiteUrl, SITE_ORIGIN } from "@/lib/site-url";
import "cropperjs/dist/cropper.css";

const roboto = Roboto({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "700", "900"],
  display: "swap",
  variable: "--font-roboto",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: "PNTECH - Giải pháp công nghệ toàn diện",
  description:
    "Thiết bị CNTT, máy chủ, thiết bị mạng và phần mềm bản quyền chính hãng tại PNTECH Việt Nam.",
  icons: {
    icon: "/pntech-mark.svg",
    shortcut: "/pntech-mark.svg",
  },
};

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "PNTECH",
  url: SITE_ORIGIN,
  logo: absoluteSiteUrl("/pntech-logo.svg"),
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [categories, comparisonProductTypes] = await Promise.all([
    getNavigationCategories().catch(() => []),
    getCachedProducts({ page: 1, limit: 1 }).then((result) => result.facets?.productTypes ?? []).catch(() => []),
  ]);

  return (
    <html lang="vi">
      <body className={`${roboto.variable} antialiased`}>
        <AuthInitializer />
        <Suspense fallback={null}>
          <AuthModalLoader />
        </Suspense>
        <ToastContainer />
        <ApplicationShell categories={categories} comparisonProductTypes={comparisonProductTypes}>
          {children}
        </ApplicationShell>
        <script
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationSchema),
          }}
          type="application/ld+json"
        />
      </body>
    </html>
  );
}
