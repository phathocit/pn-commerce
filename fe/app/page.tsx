import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BookOpen, PackageCheck, Wrench } from "lucide-react";
import type { Metadata } from "next";
import { ArticleSection } from "@/components/shared/article-section";
import { FeaturedProductsSection } from "@/components/shared/featured-products-section";
import { HomeCategoryLinks } from "@/components/shared/home-category-links";
import { HomeHeroSlider } from "@/components/shared/home-hero-slider";
import { getNavigationCategories } from "@/lib/api/categories";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: "PNTECH | Thiết bị công nghệ và linh kiện PC",
  description: "Chọn thiết bị công nghệ theo nhu cầu, tìm linh kiện phù hợp và tự xây dựng cấu hình PC tại PNTECH.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    title: "PNTECH | Thiết bị công nghệ và linh kiện PC",
    description: "Khám phá thiết bị, linh kiện và công cụ xây dựng PC tại PNTECH.",
    url: "/",
    images: [{ url: "/images/pntech-tech-hero.png", alt: "Không gian thiết bị công nghệ PNTECH" }],
  },
  twitter: { card: "summary_large_image" },
};

export const dynamic = "force-dynamic";

const shoppingShortcuts = [
  { title: "Xây dựng PC", detail: "Chọn linh kiện tương thích", href: "/lap-rap-pc/", Icon: Wrench },
  { title: "Tra cứu đơn", detail: "Theo dõi đơn hàng của bạn", href: "/tra-cuu-don/", Icon: PackageCheck },
  { title: "Bài viết", detail: "Kinh nghiệm chọn thiết bị", href: "/bai-viet/", Icon: BookOpen },
];

export default async function Home() {
  const categories = await getNavigationCategories().catch(() => []);

  return (
    <main className={styles.home}>
      <HomeHeroSlider />

      <div className={styles.container}>
        <section className={styles.shortcutGrid} aria-label="Công cụ mua sắm">
          {shoppingShortcuts.map(({ title, detail, href, Icon }, index) => (
            <Link className={styles.shortcut} href={href} key={title}>
              <span className={styles.shortcutIcon}><Icon size={21} aria-hidden="true" /></span>
              <span className={styles.shortcutCopy}><small>0{index + 1}</small><strong>{title}</strong><span>{detail}</span></span>
              <ArrowRight className={styles.shortcutArrow} size={18} aria-hidden="true" />
            </Link>
          ))}
        </section>

        <section className={styles.categorySection} aria-labelledby="categories-title">
          <div className={styles.sectionHeading}>
            <div><p className={styles.sectionEyebrow}>CHỌN THEO NHÓM SẢN PHẨM</p><h2 id="categories-title">Bạn đang tìm gì?</h2></div>
            <Link href="/san-pham/" className={styles.viewAll}>Tất cả sản phẩm <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          <HomeCategoryLinks categories={categories} />
        </section>

        <section className={styles.productsSection} aria-labelledby="products-title">
          <div className={styles.sectionHeading}>
            <div><p className={styles.sectionEyebrow}>CẬP NHẬT TỪ DANH MỤC</p><h2 id="products-title">Sản phẩm đáng chú ý</h2></div>
          </div>
          <FeaturedProductsSection />
        </section>

        <section className={styles.builderBanner} aria-labelledby="builder-title">
          <Image src="/images/pntech-pc-builder.png" alt="" fill sizes="(max-width: 1320px) 100vw, 1320px" className={styles.builderImage} />
          <div className={styles.builderShade} aria-hidden="true" />
          <div className={styles.builderCopy}>
            <p className={styles.sectionEyebrow}>PC BUILDER PNTECH</p>
            <h2 id="builder-title">Dựng PC chuẩn, đúng chất riêng.</h2>
            <p>Chọn từng linh kiện, kiểm tra cấu hình và lưu lại bộ PC phù hợp với nhu cầu.</p>
            <div className={styles.builderActions}>
              <Link href="/lap-rap-pc/" className={styles.primaryButton}>Bắt đầu xây dựng <ArrowRight size={17} aria-hidden="true" /></Link>
              <Link href="/san-pham/?category=linh-kien-may-tinh" className={styles.secondaryButton}>Khám phá linh kiện</Link>
            </div>
            <div className={styles.builderProof} aria-label="Điểm nổi bật">
              <span>Chọn linh kiện phù hợp</span><span>Đối chiếu cấu hình</span><span>Lưu lựa chọn của bạn</span>
            </div>
          </div>
        </section>
      </div>

      <div className={styles.articles}><ArticleSection /></div>
    </main>
  );
}
