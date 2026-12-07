/** Normalize storage keys returned by the API for use with next/image. */
export function getImageSrc(imageUrl: string): string {
  if (/^(https?:)?\/\//i.test(imageUrl) || imageUrl.startsWith("/")) {
    return imageUrl;
  }

  return `/media/${imageUrl.replace(/^\/+/, "")}`;
}
