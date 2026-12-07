"use client";

import { useState } from "react";
import Image from "next/image";
import type { ApiProduct, ApiVariant } from "@/lib/api/products";
import { ProductImageUtilityButtons } from "./product-actions";

type GalleryImageItem = {
  url: string;
  alt?: string;
};

export function ProductGallery({
  name,
  images,
  product,
  variants,
}: {
  name: string;
  images: (string | GalleryImageItem)[];
  product: ApiProduct;
  variants: ApiVariant[];
}) {
  const normalizedImages: GalleryImageItem[] = images.map((item) =>
    typeof item === "string" ? { url: item, alt: name } : item,
  );

  const [selectedIndex, setSelectedIndex] = useState(0);

  const safeSelectedIndex = normalizedImages.length
    ? Math.min(selectedIndex, normalizedImages.length - 1)
    : 0;
  const currentImage = normalizedImages[safeSelectedIndex] ?? null;

  return (
    <div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-slate-200 bg-slate-50 shadow-sm lg:aspect-auto lg:h-[min(48vh,420px)]">
        {currentImage?.url ? (
          <Image
            alt={currentImage.alt || name}
            className="object-contain p-2 transition duration-300"
            fill
            priority
            sizes="(max-width: 768px) 100vw, 50vw"
            src={currentImage.url}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300">
            <svg
              className="h-16 w-16 text-slate-300"
              fill="none"
              stroke="currentColor"
              strokeWidth={1}
              viewBox="0 0 24 24"
            >
              <path
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="mt-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Chưa có hình ảnh
            </span>
          </div>
        )}
        <span className="absolute left-3 top-3 rounded bg-vnx-primary px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-sm">
          Chính hãng 100%
        </span>
        <ProductImageUtilityButtons product={product} variants={variants} />
        {normalizedImages.length > 1 && (
          <span className="absolute bottom-3 right-3 rounded bg-black/60 px-2 py-0.5 text-xs font-semibold text-white backdrop-blur-sm">
            {safeSelectedIndex + 1} / {normalizedImages.length}
          </span>
        )}
      </div>

      {normalizedImages.length > 1 && (
        <div className="mt-3 grid grid-cols-5 gap-2.5 sm:grid-cols-6">
          {normalizedImages.map((img, index) => (
            <button
              aria-label={`Xem ảnh ${index + 1}: ${img.alt || name}`}
              className={`relative aspect-square overflow-hidden rounded-md border-2 bg-white transition ${
                safeSelectedIndex === index
                  ? "border-vnx-primary ring-2 ring-[#dbe3d4]"
                  : "border-slate-200 hover:border-slate-400"
              }`}
              key={index}
              onClick={() => setSelectedIndex(index)}
              type="button"
            >
              <Image
                alt={img.alt || `${name} - thu nhỏ ${index + 1}`}
                className="object-contain p-1"
                fill
                sizes="80px"
                src={img.url}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
