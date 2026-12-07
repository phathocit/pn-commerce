import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { withApiTrailingSlash } from './lib/api/client';
import { BETA_CATEGORY_REDIRECTS } from './lib/legacy-category-redirects';

const PUBLIC_PAGES = new Set([
  '/',
  '/san-pham',
  '/bai-viet',
  '/ve-chung-toi',
  '/tra-cuu-don',
  '/lap-rap-pc',
]);

// These utility routes stay available to support product purchase and account flows.
const PURCHASE_AND_ACCOUNT_PAGES = new Set([
  '/gio-hang',
  '/thanh-toan',
  '/thanh-toan/ket-qua',
  '/dang-nhap',
  '/dang-ky',
  '/quen-mat-khau',
  '/dat-lai-mat-khau',
  '/tai-khoan',
  '/tai-khoan/doi-mat-khau',
]);

const RESERVED_ROOT_ROUTES = new Set([
  '_not-found',
  'admin',
  'bai-viet',
  'chu-ki-so',
  'chu-ky-so',
  'dang-ky',
  'dang-nhap',
  'dat-lai-mat-khau',
  'dev',
  'dich-vu',
  'giai-phap-so',
  'gio-hang',
  'hoa-don-dien-tu',
  'lap-rap-pc',
  'quen-mat-khau',
  'san-pham',
  'shop',
  'tai-khoan',
  'thanh-toan',
  'tra-cuu-don',
  'tu-van',
  've-chung-toi',
]);

const PRIVATE_ROBOTS_PATHS = new Set([
  ...PURCHASE_AND_ACCOUNT_PAGES,
  '/tra-cuu-don',
]);

const PUBLIC_STATIC_FILES = new Set([
  '/favicon.ico',
  '/llms.txt',
  '/pntech-logo.svg',
  '/pntech-mark.svg',
  '/robots.txt',
  '/sitemap.xml',
]);

const PUBLIC_STATIC_DIRECTORIES = [
  '/about', '/banner', '/banphim', '/cam', '/card', '/cate', '/cate_new', '/chuot',
  '/cpu', '/fan', '/feature', '/gif', '/icons', '/images', '/khac', '/main',
  '/manhinh', '/network', '/nguon', '/partner', '/payment', '/pc', '/ram',
  '/service', '/services', '/ssd', '/tainghe', '/video',
];

function notFound() {
  const html = `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>404 | PNTECH</title>
    <style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f4f7fc;color:#14213d;font-family:Arial,Helvetica,sans-serif}.card{width:min(100%,560px);padding:40px;border:1px solid #dce5f2;border-radius:20px;background:#fff;box-shadow:0 20px 60px #163c7a14}.brand{margin:0;color:#2454d3;font-size:14px;font-weight:800;letter-spacing:.14em}.code{margin:32px 0 8px;color:#2454d3;font-size:12px;font-weight:800;letter-spacing:.16em}.title{margin:0;font-size:32px;letter-spacing:-.04em}.description{margin:12px 0 24px;color:#5d6b82;line-height:1.65}.links{display:flex;flex-wrap:wrap;gap:12px}.links a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:8px;background:#2454d3;color:#fff;font-size:14px;font-weight:700;text-decoration:none}.links a+ a{border:1px solid #dce5f2;background:#fff;color:#2454d3}@media(max-width:480px){.card{padding:28px}.title{font-size:27px}}
    </style>
  </head>
  <body>
    <main class="card">
      <p class="brand">PNTECH</p>
      <p class="code">404 · NOT FOUND</p>
      <h1 class="title">Trang không khả dụng</h1>
      <p class="description">Địa chỉ này không tồn tại hoặc hiện không được cung cấp.</p>
      <nav class="links" aria-label="Điều hướng">
        <a href="/">Về trang chủ</a>
        <a href="/san-pham/">Xem sản phẩm</a>
      </nav>
    </main>
  </body>
</html>`;

  return new NextResponse(html, {
    status: 404,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

function isAllowedContentPath(pathname: string) {
  if (PUBLIC_PAGES.has(pathname) || PURCHASE_AND_ACCOUNT_PAGES.has(pathname)) return true;
  if (/^\/bai-viet\/[^/]+$/.test(pathname)) return true;
  return false;
}

function utilityPageResponse() {
  const response = NextResponse.next();
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}

function isPublicStaticAsset(pathname: string) {
  if (PUBLIC_STATIC_FILES.has(pathname)) return true;
  if (!/\.[^/]+$/.test(pathname)) return false;
  return PUBLIC_STATIC_DIRECTORIES.some((directory) => pathname.startsWith(`${directory}/`));
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname.replace(/\/+$/, '') || '/';
  const segments = pathname.split('/').filter(Boolean);

  // Let Next serve known static assets. Missing root-level files are checked as
  // product slugs below instead of falling through to the dynamic [slug] route.
  if (isPublicStaticAsset(pathname)) return NextResponse.next();

  // Uploaded images are served through the media rewrite to the authenticated
  // storage service; they must bypass the app's product-slug allowlist.
  if (pathname.startsWith('/media/')) return NextResponse.next();

  // Admin has its own authentication guard; API, Next assets and files bypass this matcher.
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return NextResponse.next();
  }

  const configuredRedirectStatus = process.env.NEXT_PUBLIC_LEGACY_CATEGORY_REDIRECT_STATUS;
  const categoryRedirectStatus = configuredRedirectStatus === '301' ? 301 : configuredRedirectStatus === '302' ? 302 : null;
  if (categoryRedirectStatus && segments.length === 1) {
    const targetPath = BETA_CATEGORY_REDIRECTS[segments[0]];
    if (targetPath) return NextResponse.redirect(new URL(targetPath, request.url), categoryRedirectStatus);
  }

  if (isAllowedContentPath(pathname)) {
    return PRIVATE_ROBOTS_PATHS.has(pathname) ? utilityPageResponse() : NextResponse.next();
  }

  // Product details use the app's [slug] route. Validate against the catalog so an
  // unrelated or hidden one-segment route cannot fall through to that dynamic page.
  if (segments.length === 1 && !RESERVED_ROOT_ROUTES.has(segments[0])) {
    const slug = segments[0];
    const apiUrl =
      process.env.API_INTERNAL_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      'http://localhost:3002/api/v1';

    try {
      const response = await fetch(`${apiUrl}${withApiTrailingSlash(`/catalog/products/${encodeURIComponent(slug)}`)}`, {
        headers: { Accept: 'application/json' },
        redirect: 'manual',
      });

      if (response.status === 301 || response.status === 302) {
        let targetPath = response.headers.get('location');
        if (!targetPath) {
          try {
            const body = await response.json();
            targetPath = body.targetPath;
          } catch {}
        }
        if (targetPath) {
          if (!targetPath.startsWith('/')) targetPath = `/${targetPath}`;
          if (!targetPath.endsWith('/')) targetPath = `${targetPath}/`;
          const destination = new URL(targetPath, request.url);
          if (destination.origin === request.nextUrl.origin) {
            return NextResponse.redirect(destination, 301);
          }
        }
      }

      if (response.status === 200) return NextResponse.next();
    } catch {
      // Fail closed: the dynamic product route must not expose another page on API errors.
    }
  }

  return notFound();
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image).*)',
  ],
};
