import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Blocks, GitCompareArrows, SlidersHorizontal } from "lucide-react";
import styles from "./about.module.css";

export const metadata: Metadata = {
  title: "Về PNTECH",
  description: "Tìm hiểu các công cụ PNTECH dành cho việc khám phá, so sánh và xây dựng cấu hình thiết bị.",
  alternates: { canonical: "/ve-chung-toi/" },
  openGraph: {
    title: "Về PNTECH",
    description: "Khám phá sản phẩm, so sánh lựa chọn và tự xây dựng cấu hình PC trên PNTECH.",
    type: "website",
    images: [{ url: "/images/pntech-workspace-hero.png", width: 1672, height: 936, alt: "Không gian làm việc cùng thiết bị công nghệ" }],
  },
};

const tools = [
  {
    number: "01",
    title: "Khám phá",
    description: "Duyệt sản phẩm và lọc danh mục để tìm lựa chọn phù hợp với nhu cầu.",
    href: "/san-pham/",
    action: "Xem sản phẩm",
    Icon: Blocks,
  },
  {
    number: "02",
    title: "Đặt cạnh nhau",
    description: "Dùng danh sách so sánh để xem các thông số quan trọng trong cùng một lượt.",
    href: "/san-pham/",
    action: "Mở danh mục",
    Icon: GitCompareArrows,
  },
  {
    number: "03",
    title: "Tự cấu hình",
    description: "Chọn linh kiện và theo dõi cấu hình trong công cụ dựng PC.",
    href: "/lap-rap-pc/",
    action: "Dựng PC",
    Icon: SlidersHorizontal,
  },
];

export default function AboutUsPage() {
  return (
    <main className={styles.about}>
      <section className={styles.intro}>
        <nav aria-label="Đường dẫn" className={styles.breadcrumb}>
          <Link href="/">Trang chủ</Link><span aria-hidden="true">/</span><span aria-current="page">Về PNTECH</span>
        </nav>

        <div className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}><span>PNTECH</span> / GIỚI THIỆU</p>
            <h1>Chọn đúng thiết bị. Tự tin với lựa chọn.</h1>
            <p className={styles.lead}>
              PNTECH tập trung vào những việc giúp bạn ra quyết định: tìm hiểu sản phẩm, so sánh lựa chọn và tự xây dựng cấu hình PC.
            </p>
            <Link className={styles.primaryLink} href="/san-pham/">Bắt đầu khám phá <ArrowRight aria-hidden="true" size={16} /></Link>
          </div>
          <figure className={styles.heroImage}>
            <Image
              src="/images/pntech-workspace-hero.png"
              alt="Máy tính và thiết bị trong một không gian làm việc tông gỗ, màu trung tính"
              fill
              priority
              sizes="(max-width: 800px) 100vw, 52vw"
              className="object-cover"
            />
            <figcaption><span>PNTECH / 01</span><span>THIẾT BỊ • CẤU HÌNH</span></figcaption>
          </figure>
        </div>
      </section>

      <section className={styles.toolsSection} aria-labelledby="tools-heading">
        <div className={styles.sectionIntro}>
          <p className={styles.eyebrow}><span>CÁCH SỬ DỤNG</span></p>
          <h2 id="tools-heading">Mọi thứ bắt đầu từ nhu cầu của bạn.</h2>
          <p>Ba công cụ để tìm thông tin, cân nhắc và hoàn thiện lựa chọn.</p>
        </div>
        <div className={styles.toolList}>
          {tools.map(({ number, title, description, href, action, Icon }) => (
            <article className={styles.tool} key={number}>
              <span className={styles.toolNumber}>{number}</span>
              <span className={styles.toolIcon}><Icon aria-hidden="true" size={20} /></span>
              <div className={styles.toolCopy}>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              <Link href={href} className={styles.toolLink}>{action}<ArrowRight aria-hidden="true" size={15} /></Link>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.closing}>
        <div>
          <p className={styles.eyebrow}><span>BẮT ĐẦU LỰA CHỌN</span></p>
          <h2>Điều bạn cần tìm đang ở bước tiếp theo.</h2>
        </div>
        <Link href="/san-pham/" className={styles.closingLink}>Mở danh mục sản phẩm <ArrowRight aria-hidden="true" size={16} /></Link>
      </section>
    </main>
  );
}
