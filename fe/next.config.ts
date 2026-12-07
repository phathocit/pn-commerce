import type { NextConfig } from "next";

const apiInternalUrl = process.env.API_INTERNAL_URL || "http://127.0.0.1:8000/api/v1";
const minioInternalUrl = process.env.MINIO_INTERNAL_URL || "http://minio:9000";
const isProduction = process.env.NODE_ENV === "production";
const configuredSiteOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim();
const siteWebSocketOrigin = configuredSiteOrigin
  ? new URL(configuredSiteOrigin).origin.replace(/^http/, "ws")
  : undefined;
const contentSecurityPolicy = isProduction
  ? [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://accounts.google.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://cdn.hstatic.net https://images.unsplash.com https://lh3.googleusercontent.com",
      "font-src 'self' data:",
      `connect-src 'self' https://accounts.google.com${siteWebSocketOrigin ? ` ${siteWebSocketOrigin}` : ""}`,
      "frame-src https://accounts.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      "upgrade-insecure-requests",
    ].join("; ")
  : "object-src 'none'; base-uri 'self'; frame-ancestors 'self'";

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/api/v1/:path*", destination: `${apiInternalUrl}/:path*` },
        {
          source: "/media/pntech/users/:userId/avatars/:filename",
          destination: `${apiInternalUrl}/media/users/:userId/avatars/:filename`,
        },
        {
          source: "/media/pntech/:folder/:filename",
          destination: `${apiInternalUrl}/media/:folder/:filename`,
        },
        {
          source: "/media/pntech-staging/:folder/:filename",
          destination: `${minioInternalUrl}/pntech-staging/:folder/:filename`,
        },
        {
          source: "/media/:folder/:filename",
          destination: `${apiInternalUrl}/media/:folder/:filename`,
        },
        {
          source: "/media/users/:userId/avatars/:filename",
          destination: `${apiInternalUrl}/media/users/:userId/avatars/:filename`,
        },
      ],
    };
  },
  async redirects() {
    return [
      {
        source: "/shop/",
        destination: "/san-pham/",
        permanent: true,
      },
      {
        source: "/san-pham/:slug/",
        destination: "/:slug/",
        permanent: true,
      },
    ];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          ...(isProduction
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
        ],
      },
      {
        source: "/dat-lai-mat-khau/:path*",
        headers: [
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          {
            key: "Cache-Control",
            value: "no-store, max-age=0",
          },
        ],
      },
      {
        source: "/video/home-components-bf929be5f3ee.webm",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/video/home-components-bedf6462de69.mp4",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/video/home-components-7786b0ff0c91.webp",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  trailingSlash: true,
  images: {
    formats: ["image/webp"],
    qualities: [10, 75, 80, 90],
    dangerouslyAllowLocalIP: !isProduction,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      ...(!isProduction ? [
        {
          protocol: "http" as const,
          hostname: "localhost",
          port: "9000",
          pathname: "/pntech/**",
        },
        {
          protocol: "http" as const,
          hostname: "127.0.0.1",
          port: "9000",
          pathname: "/pntech/**",
        },
        { protocol: "https" as const, hostname: "localhost" },
      ] : []),
    ],
  },
};

export default nextConfig;
