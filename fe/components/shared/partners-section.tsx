"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import { SectionHeading } from "./section-heading";
import styles from "./partners-section.module.css";

const partners = [
  { name: "New Relic", image: "/partner/nr.png" },
  { name: "ManageEngine", image: "/partner/me.webp" },
  { name: "Microsoft 365", image: "/partner/mcs.webp" },
  { name: "Sophos", image: "/partner/sophos.webp" },
  { name: "SOTI", image: "/partner/soti.webp" },
  { name: "Cisco Systems", image: "/partner/cisco.webp" },
];

export function PartnersSection() {
  return (
    <section className="relative z-0 overflow-hidden border-y border-slate-200 bg-slate-50 py-14 lg:py-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <SectionHeading title="Đối tác công nghệ" />
        <div className={styles.stage} aria-label="Các đối tác công nghệ của PNTECH">
          <div className={styles.orbit}>
            {partners.map((partner, index) => (
              <div
                className={styles.partner}
                key={partner.name}
                style={{
                  "--partner-angle": `${index * 60}deg`,
                  "--depth-delay": `${-(32 * index) / partners.length}s`,
                } as CSSProperties}
              >
                <div className={styles.depth}>
                  <div className={styles.card}>
                    <div className={styles.cardFace}>
                      <Image
                        alt={`Đối tác ${partner.name}`}
                        className="object-contain"
                        fill
                        sizes="(max-width: 640px) 130px, 200px"
                        src={partner.image}
                      />
                    </div>
                    <div className={styles.cardBack} aria-hidden="true">
                      <Image
                        alt=""
                        className="object-contain"
                        fill
                        sizes="(max-width: 640px) 130px, 200px"
                        src={partner.image}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
