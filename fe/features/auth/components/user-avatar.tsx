"use client";

import Image from "next/image";

type UserAvatarProps = {
  src: string;
  alt: string;
  size: number;
  className: string;
};

export function getAvatarSource(src: string) {
  if (src.startsWith("/")) return src;

  try {
    const url = new URL(src);
    // Uploaded avatars may be returned as the MinIO public URL. Route them
    // through the app's credentialed media proxy instead of exposing MinIO.
    const mediaPath = url.pathname.match(/^\/(pntech|pntech-staging)\/(.+)$/);
    if (mediaPath) return `/media/${mediaPath[1]}/${mediaPath[2]}${url.search}`;
    if (url.pathname.startsWith("/media/")) return `${url.pathname}${url.search}`;
  } catch {
    return src;
  }

  return src;
}

export function UserAvatar({ src, alt, size, className }: UserAvatarProps) {
  return (
    <Image
      src={getAvatarSource(src)}
      alt={alt}
      width={size}
      height={size}
      sizes={`${size}px`}
      quality={80}
      unoptimized
      loading="lazy"
      className={className}
    />
  );
}
