const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim();

export const SITE_ORIGIN = (configuredOrigin || "http://localhost:3000").replace(/\/+$/, "");

export function absoluteSiteUrl(path: string) {
  return new URL(path.replace(/^\/+/, ""), `${SITE_ORIGIN}/`).toString();
}
