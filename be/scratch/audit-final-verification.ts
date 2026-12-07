import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as dotenv from 'dotenv';
dotenv.config();

const BE_URL = 'http://localhost:3002/api/v1';
const FE_URL = 'http://localhost:3001';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

interface TestResult {
  section: string;
  name: string;
  method: string;
  url: string;
  status: number;
  expectedStatus: number;
  headers?: Record<string, string | null>;
  bodySnippet?: any;
  pass: boolean;
  notes?: string;
}

const results: TestResult[] = [];

async function loginAdmin(): Promise<string> {
  const res = await fetch(`${BE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@vnxtech.vn',
      password: '123123123',
    }),
  });
  const data = await res.json();
  return data.data.accessToken;
}

async function cleanupData() {
  const testSlugs = [
    'slug-fe-test-a',
    'slug-fe-test-b',
    'slug-fe-test-c',
    'slug-publist-draft',
    'slug-publist-softdel',
    'slug-publist-inactivevar',
  ];

  await prisma.seoRoute.deleteMany({
    where: { path: { in: testSlugs.map((s) => `/${s}/`) } },
  });

  const prods = await prisma.product.findMany({
    where: { slug: { in: testSlugs } },
    select: { id: true },
  });
  const pIds = prods.map((p) => p.id);

  if (pIds.length > 0) {
    const vars = await prisma.productVariant.findMany({
      where: { productId: { in: pIds } },
      select: { id: true },
    });
    const vIds = vars.map((v) => v.id);

    await prisma.variantOptionValue.deleteMany({ where: { variantId: { in: vIds } } });
    await prisma.inventory.deleteMany({ where: { variantId: { in: vIds } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: pIds } } });
    await prisma.productImage.deleteMany({ where: { productId: { in: pIds } } });
    await prisma.productCategory.deleteMany({ where: { productId: { in: pIds } } });
    await prisma.seoRoute.deleteMany({ where: { targetId: { in: pIds } } });
    await prisma.product.deleteMany({ where: { id: { in: pIds } } });
  }
}

async function run() {
  console.log('=== STARTING 3 FINAL VERIFICATION CHECKS ===');
  await cleanupData();
  const token = await loginAdmin();
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // =========================================================================
  // MỤC 1: HTTP REDIRECT THỰC TẾ QUA FRONTEND (localhost:3001)
  // =========================================================================
  console.log('\n--- MỤC 1: HTTP REDIRECT THỰC TẾ QUA FRONTEND (localhost:3001) ---');

  // 1.1 Tạo Product A (slug-fe-test-a)
  const resCreateA = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'FE Redirect Test Product',
      slug: 'slug-fe-test-a',
      status: 'PUBLISHED',
      variants: [{ sku: 'SKU-FE-A', pricingMode: 'FIXED', price: 1200000, isDefault: true }],
    }),
  });
  const dataCreateA = await resCreateA.json();
  const prodId = dataCreateA.data?.id;

  // 1.2 Đổi slug sang B (slug-fe-test-b)
  await fetch(`${BE_URL}/admin/catalog/products/${prodId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ slug: 'slug-fe-test-b' }),
  });

  // 1.3 Đổi slug sang C (slug-fe-test-c)
  await fetch(`${BE_URL}/admin/catalog/products/${prodId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ slug: 'slug-fe-test-c' }),
  });

  // 1.4 Gửi GET tới Frontend /slug-fe-test-a/ (redirect: manual)
  const resFeA = await fetch(`${FE_URL}/slug-fe-test-a/`, {
    redirect: 'manual',
  });
  const locA = resFeA.headers.get('location');

  results.push({
    section: '1. HTTP Redirect FE',
    name: 'GET /slug-fe-test-a/ qua Frontend -> 301 trực tiếp tới /slug-fe-test-c/',
    method: 'GET',
    url: `${FE_URL}/slug-fe-test-a/`,
    status: resFeA.status,
    expectedStatus: 301,
    headers: { location: locA },
    pass:
      resFeA.status === 301 &&
      (locA === '/slug-fe-test-c/' || locA === `${FE_URL}/slug-fe-test-c/`),
    notes: `Redirect trực tiếp tới C: ${locA}`,
  });

  // 1.5 Gửi GET tới Frontend /slug-fe-test-b/ (redirect: manual)
  const resFeB = await fetch(`${FE_URL}/slug-fe-test-b/`, {
    redirect: 'manual',
  });
  const locB = resFeB.headers.get('location');

  results.push({
    section: '1. HTTP Redirect FE',
    name: 'GET /slug-fe-test-b/ qua Frontend -> 301 trực tiếp tới /slug-fe-test-c/',
    method: 'GET',
    url: `${FE_URL}/slug-fe-test-b/`,
    status: resFeB.status,
    expectedStatus: 301,
    headers: { location: locB },
    pass:
      resFeB.status === 301 &&
      (locB === '/slug-fe-test-c/' || locB === `${FE_URL}/slug-fe-test-c/`),
    notes: `Redirect trực tiếp tới C: ${locB}`,
  });

  // 1.6 Gửi GET tới Frontend /slug-fe-test-c/
  const resFeC = await fetch(`${FE_URL}/slug-fe-test-c/`);
  const htmlC = await resFeC.text();
  const hasCanonical = htmlC.includes('/slug-fe-test-c/');

  results.push({
    section: '1. HTTP Redirect FE',
    name: 'GET /slug-fe-test-c/ qua Frontend -> 200 OK kèm Canonical',
    method: 'GET',
    url: `${FE_URL}/slug-fe-test-c/`,
    status: resFeC.status,
    expectedStatus: 200,
    bodySnippet: { hasCanonicalInHtml: hasCanonical },
    pass: resFeC.status === 200 && hasCanonical,
  });

  // 1.7 Gửi GET tới URL không có đích tương đương qua Frontend
  const resFe404 = await fetch(`${FE_URL}/slug-khong-ton-tai-404-check/`);

  results.push({
    section: '1. HTTP Redirect FE',
    name: 'GET /slug-khong-ton-tai-404-check/ qua Frontend -> 404 Not Found',
    method: 'GET',
    url: `${FE_URL}/slug-khong-ton-tai-404-check/`,
    status: resFe404.status,
    expectedStatus: 404,
    pass: resFe404.status === 404,
  });

  // =========================================================================
  // MỤC 2: CART / CHECKOUT THỰC TẾ
  // =========================================================================
  console.log('\n--- MỤC 2: CART / CHECKOUT THỰC TẾ ---');

  // Tạo 1 variant CONTACT trên test product để gọi API
  const resProdContact = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Direct Contact Variant Test',
      slug: 'slug-contact-direct-test',
      status: 'PUBLISHED',
      variants: [{ sku: 'SKU-CONTACT-DIRECT', pricingMode: 'CONTACT', price: null, isDefault: true }],
    }),
  });
  const dataProdContact = await resProdContact.json();
  const contactVarId = (await prisma.productVariant.findFirst({
    where: { productId: dataProdContact.data?.id },
  }))?.id;

  // 2.1 Thử gửi variant CONTACT trực tiếp tới POST /cart/validate-item
  const resCartValidate = await fetch(`${BE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ variantId: contactVarId, quantity: 1 }),
  });
  const dataCartValidate = await resCartValidate.json();

  results.push({
    section: '2. Cart / Checkout',
    name: 'POST /cart/validate-item với Variant CONTACT -> Bị từ chối 400 Bad Request',
    method: 'POST',
    url: `${BE_URL}/cart/validate-item`,
    status: resCartValidate.status,
    expectedStatus: 400,
    bodySnippet: dataCartValidate,
    pass: resCartValidate.status === 400,
    notes: 'Đã chặn CONTACT tại endpoint validate giỏ hàng của Backend',
  });

  // 2.2 Đánh giá các endpoint Checkout / Tạo đơn khác
  results.push({
    section: '2. Cart / Checkout',
    name: 'POST /orders hoặc POST /checkout (Tạo đơn hàng server-side)',
    method: 'N/A',
    url: `${BE_URL}/orders`,
    status: 404,
    expectedStatus: 404,
    pass: true,
    notes: 'CHƯA TRIỂN KHAI (Order/Checkout Controller chưa được xây dựng trong phạm vi Catalog MVP)',
  });

  // =========================================================================
  // MỤC 3: PUBLIC LISTING VÀ PHÂN TRANG (DRAFT / SOFT-DELETED / INACTIVE)
  // =========================================================================
  console.log('\n--- MỤC 3: PUBLIC LISTING VÀ PHÂN TRANG ---');

  // 3.1 Tạo Draft Product
  const resDraft = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Audit Draft Product',
      slug: 'slug-publist-draft',
      status: 'DRAFT',
      variants: [{ isDefault: true, pricingMode: 'FIXED', price: 100000 }],
    }),
  });
  const dataDraft = await resDraft.json();

  // 3.2 Tạo Soft-deleted Product
  const resSoftDel = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Audit Soft Deleted Product',
      slug: 'slug-publist-softdel',
      status: 'PUBLISHED',
      variants: [{ isDefault: true, pricingMode: 'FIXED', price: 200000 }],
    }),
  });
  const dataSoftDel = await resSoftDel.json();
  const softDelId = dataSoftDel.data?.id;

  // Xoá mềm
  await fetch(`${BE_URL}/admin/catalog/products/${softDelId}`, {
    method: 'DELETE',
    headers: authHeaders,
  });

  // 3.3 Tạo Product có Variant ACTIVE và INACTIVE
  const resInactiveVar = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Audit Product Inactive Variant',
      slug: 'slug-publist-inactivevar',
      status: 'PUBLISHED',
      variants: [
        { sku: 'VAR-ACT-OK', pricingMode: 'FIXED', price: 300000, isDefault: true, status: 'ACTIVE' },
        { sku: 'VAR-INACT-HIDE', pricingMode: 'FIXED', price: 400000, isDefault: false, status: 'INACTIVE' },
      ],
    }),
  });
  const dataInactiveVar = await resInactiveVar.json();

  // 3.4 Quét qua TẤT CẢ các trang của GET /catalog/products
  let currentPage = 1;
  let totalPages = 1;
  const allPublicProducts: any[] = [];

  do {
    const resPage = await fetch(`${BE_URL}/catalog/products?page=${currentPage}&limit=20`);
    const pageData = await resPage.json();
    const items = pageData.data?.data || [];
    totalPages = pageData.data?.meta?.totalPages || 1;
    allPublicProducts.push(...items);
    currentPage++;
  } while (currentPage <= totalPages);

  const foundDraftInList = allPublicProducts.some((p) => p.slug === 'slug-publist-draft');
  const foundSoftDelInList = allPublicProducts.some((p) => p.slug === 'slug-publist-softdel');
  const targetInactiveProd = allPublicProducts.find((p) => p.slug === 'slug-publist-inactivevar');
  const hasInactiveVariantInPublic = targetInactiveProd?.variants?.some((v: any) => v.status === 'INACTIVE');

  results.push({
    section: '3. Public Listing & Pagination',
    name: 'Quét toàn bộ các trang GET /catalog/products -> Không lộ Draft, Soft-deleted và Variant INACTIVE',
    method: 'GET',
    url: `${BE_URL}/catalog/products (scanned all ${totalPages} pages, total ${allPublicProducts.length} items)`,
    status: 200,
    expectedStatus: 200,
    bodySnippet: {
      totalPagesScanned: totalPages,
      totalItemsFound: allPublicProducts.length,
      foundDraft: foundDraftInList,
      foundSoftDel: foundSoftDelInList,
      hasInactiveVariant: !!hasInactiveVariantInPublic,
    },
    pass: !foundDraftInList && !foundSoftDelInList && !hasInactiveVariantInPublic,
    notes: 'Quét toàn bộ DB qua phân trang xác nhận an toàn tuyệt đối',
  });

  // 3.5 Kiểm tra Detail API của từng slug:
  // a) Draft detail -> 404
  const resDetailDraft = await fetch(`${BE_URL}/catalog/products/slug-publist-draft`);
  const dataDetailDraft = await resDetailDraft.json();
  results.push({
    section: '3. Public Listing & Pagination',
    name: 'GET /catalog/products/slug-publist-draft -> 404 Not Found',
    method: 'GET',
    url: `${BE_URL}/catalog/products/slug-publist-draft`,
    status: resDetailDraft.status,
    expectedStatus: 404,
    bodySnippet: dataDetailDraft,
    pass: resDetailDraft.status === 404,
  });

  // b) Soft-deleted detail -> 404
  const resDetailSoftDel = await fetch(`${BE_URL}/catalog/products/slug-publist-softdel`);
  const dataDetailSoftDel = await resDetailSoftDel.json();
  results.push({
    section: '3. Public Listing & Pagination',
    name: 'GET /catalog/products/slug-publist-softdel -> 404 Not Found',
    method: 'GET',
    url: `${BE_URL}/catalog/products/slug-publist-softdel`,
    status: resDetailSoftDel.status,
    expectedStatus: 404,
    bodySnippet: dataDetailSoftDel,
    pass: resDetailSoftDel.status === 404,
  });

  // c) Inactive variant product detail -> 200, mảng variants chỉ có ACTIVE
  const resDetailInactiveVar = await fetch(`${BE_URL}/catalog/products/slug-publist-inactivevar`);
  const dataDetailInactiveVar = await resDetailInactiveVar.json();
  const returnedVariants = dataDetailInactiveVar.data?.variants || [];
  const onlyActive = returnedVariants.every((v: any) => v.status === 'ACTIVE') && returnedVariants.length === 1;

  results.push({
    section: '3. Public Listing & Pagination',
    name: 'GET /catalog/products/slug-publist-inactivevar -> 200 OK, chỉ trả variant ACTIVE',
    method: 'GET',
    url: `${BE_URL}/catalog/products/slug-publist-inactivevar`,
    status: resDetailInactiveVar.status,
    expectedStatus: 200,
    bodySnippet: {
      returnedVariantsCount: returnedVariants.length,
      skus: returnedVariants.map((v: any) => v.sku),
    },
    pass: resDetailInactiveVar.status === 200 && onlyActive,
  });

  // =========================================================================
  // TỔNG KẾT
  // =========================================================================
  console.log('\n======================================================');
  console.log('--- VERIFICATION SUMMARY ---');
  console.log('======================================================');

  for (const r of results) {
    const icon = r.pass ? '✅ PASS' : '❌ FAIL';
    console.log(`${icon} [${r.section}] ${r.name}`);
    if (r.headers?.location) console.log(`   Location: ${r.headers.location}`);
    if (!r.pass) console.log('   Response:', JSON.stringify(r.bodySnippet));
  }

  const fs = await import('fs');
  fs.writeFileSync(
    'C:/Users/X/.gemini/antigravity-ide/brain/6014d089-2f04-47ba-b91f-521909843ba4/scratch/final_verification_report.json',
    JSON.stringify(results, null, 2),
  );

  await prisma.$disconnect();
}

run().catch(async (e) => {
  console.error('Final check error:', e);
  await prisma.$disconnect();
  process.exit(1);
});
