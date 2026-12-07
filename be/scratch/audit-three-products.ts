import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as dotenv from 'dotenv';
dotenv.config();

const BASE_URL = 'http://localhost:3002/api/v1';
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

interface AuditStep {
  step: string;
  method: string;
  path: string;
  status: number;
  expectedStatus: number;
  headersOut?: Record<string, string>;
  payload?: any;
  responseSnippet: any;
  dbState?: any;
  pass: boolean;
  notes?: string;
}

const auditSteps: AuditStep[] = [];

async function loginAdmin(): Promise<string> {
  const res = await fetch(`${BASE_URL}/auth/login`, {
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

async function cleanupSamples() {
  const slugs = [
    'sample-dell-xps-draft',
    'sample-dell-xps',
    'sample-dell-xps-new',
    'sample-custom-server',
    'sample-custom-server-v2',
    'sample-ram-corsair',
    'sample-ram-corsair-v2',
  ];

  await prisma.seoRoute.deleteMany({
    where: { path: { in: slugs.map((s) => `/${s}/`) } },
  });

  const prods = await prisma.product.findMany({
    where: { slug: { in: slugs } },
    select: { id: true },
  });
  const pIds = prods.map((p) => p.id);

  if (pIds.length > 0) {
    const vars = await prisma.productVariant.findMany({
      where: { productId: { in: pIds } },
      select: { id: true },
    });
    const vIds = vars.map((v) => v.id);

    await prisma.variantOptionValue.deleteMany({
      where: { variantId: { in: vIds } },
    });
    await prisma.inventory.deleteMany({ where: { variantId: { in: vIds } } });
    await prisma.productVariant.deleteMany({
      where: { productId: { in: pIds } },
    });
    await prisma.productOptionValue.deleteMany({
      where: { option: { productId: { in: pIds } } },
    });
    await prisma.productOption.deleteMany({
      where: { productId: { in: pIds } },
    });
    await prisma.productImage.deleteMany({
      where: { productId: { in: pIds } },
    });
    await prisma.productCategory.deleteMany({
      where: { productId: { in: pIds } },
    });
    await prisma.seoRoute.deleteMany({ where: { targetId: { in: pIds } } });
    await prisma.product.deleteMany({ where: { id: { in: pIds } } });
  }
}

async function runAudit() {
  console.log('=== RUNNING 3 SAMPLE PRODUCTS AUDIT ===');
  await cleanupSamples();
  const token = await loginAdmin();
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // =========================================================================
  // SẢN PHẨM 1: 1 FIXED + TRACKED (sample-dell-xps)
  // =========================================================================
  console.log('\n--- SAMPLE 1: 1 FIXED + TRACKED ---');

  // 1.1 Tạo Draft
  const res1_1 = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Laptop Dell XPS 13',
      slug: 'sample-dell-xps',
      status: 'DRAFT',
      variants: [
        {
          sku: 'DELL-XPS-01',
          pricingMode: 'FIXED',
          price: 25000000,
          condition: 'NEW',
          inventoryMode: 'TRACKED',
          isDefault: true,
          quantity: 15,
          reservedQuantity: 2,
        },
      ],
    }),
  });
  const data1_1 = await res1_1.json();
  const id1 = data1_1.data?.id;

  auditSteps.push({
    step: 'Mẫu 1: Tạo Draft',
    method: 'POST',
    path: '/admin/catalog/products',
    status: res1_1.status,
    expectedStatus: 201,
    payload: { name: 'Laptop Dell XPS 13', status: 'DRAFT' },
    responseSnippet: { id: id1, status: data1_1.data?.status },
    pass: res1_1.status === 201 && data1_1.data?.status === 'DRAFT',
  });

  // 1.2 Tải lại xem Admin có đầy đủ variants và inventories không
  const res1_2 = await fetch(`${BASE_URL}/admin/catalog/products/${id1}`, {
    headers: authHeaders,
  });
  const data1_2 = await res1_2.json();
  const var1 = data1_2.data?.variants?.[0];

  auditSteps.push({
    step: 'Mẫu 1: Admin tải lại chi tiết',
    method: 'GET',
    path: `/admin/catalog/products/${id1}`,
    status: res1_2.status,
    expectedStatus: 200,
    responseSnippet: {
      name: data1_2.data?.name,
      variantCount: data1_2.data?.variants?.length,
      pricingMode: var1?.pricingMode,
      price: var1?.price,
      quantity: var1?.inventories?.[0]?.quantity,
    },
    pass:
      res1_2.status === 200 &&
      var1?.pricingMode === 'FIXED' &&
      Number(var1?.price) === 25000000 &&
      var1?.inventories?.[0]?.quantity === 15,
  });

  // 1.3 Kiểm tra Public: Draft không được xuất hiện ở public API
  const res1_3_pub = await fetch(
    `${BASE_URL}/catalog/products/sample-dell-xps`,
  );
  const data1_3_pub = await res1_3_pub.json();

  auditSteps.push({
    step: 'Mẫu 1: Public truy cập khi còn Draft -> 404',
    method: 'GET',
    path: '/catalog/products/sample-dell-xps',
    status: res1_3_pub.status,
    expectedStatus: 404,
    responseSnippet: data1_3_pub,
    pass: res1_3_pub.status === 404,
  });

  // 1.4 Publish sản phẩm
  const res1_4 = await fetch(`${BASE_URL}/admin/catalog/products/${id1}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      status: 'PUBLISHED',
    }),
  });
  const data1_4 = await res1_4.json();

  const dbSeo1_4 = await prisma.seoRoute.findUnique({
    where: { path: '/sample-dell-xps/' },
  });

  auditSteps.push({
    step: 'Mẫu 1: Publish sản phẩm -> Tạo Canonical SeoRoute',
    method: 'PUT',
    path: `/admin/catalog/products/${id1}`,
    status: res1_4.status,
    expectedStatus: 200,
    responseSnippet: { status: data1_4.data?.status },
    dbState: dbSeo1_4,
    pass:
      res1_4.status === 200 &&
      data1_4.data?.status === 'PUBLISHED' &&
      dbSeo1_4?.kind === 'CANONICAL',
  });

  // 1.5 Public truy cập sau khi Publish -> 200
  const res1_5_pub = await fetch(
    `${BASE_URL}/catalog/products/sample-dell-xps`,
  );
  const data1_5_pub = await res1_5_pub.json();

  auditSteps.push({
    step: 'Mẫu 1: Public truy cập sau khi Publish -> 200',
    method: 'GET',
    path: '/catalog/products/sample-dell-xps',
    status: res1_5_pub.status,
    expectedStatus: 200,
    responseSnippet: {
      name: data1_5_pub.data?.name,
      price: data1_5_pub.data?.variants?.[0]?.price,
    },
    pass:
      res1_5_pub.status === 200 && data1_5_pub.data?.slug === 'sample-dell-xps',
  });

  // 1.6 Sửa: Đổi slug sang 'sample-dell-xps-new'
  const res1_6 = await fetch(`${BASE_URL}/admin/catalog/products/${id1}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      slug: 'sample-dell-xps-new',
    }),
  });
  const data1_6 = await res1_6.json();

  // Kiểm tra gọi public slug cũ -> Nhận 301 với Location header
  const res1_6_old = await fetch(
    `${BASE_URL}/catalog/products/sample-dell-xps`,
    {
      redirect: 'manual',
    },
  );
  const locationHeader = res1_6_old.headers.get('location');

  auditSteps.push({
    step: 'Mẫu 1: Đổi slug -> Slug cũ trả 301 Location: /sample-dell-xps-new/',
    method: 'GET',
    path: '/catalog/products/sample-dell-xps',
    status: res1_6_old.status,
    expectedStatus: 301,
    headersOut: { location: locationHeader || '' },
    responseSnippet: { location: locationHeader },
    pass:
      res1_6_old.status === 301 && locationHeader === '/sample-dell-xps-new/',
  });

  // 1.7 Trường hợp lỗi: FIXED giá = 0 hoặc âm -> Phải bị từ chối 400
  const res1_7_err = await fetch(`${BASE_URL}/admin/catalog/products/${id1}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      variants: [
        {
          sku: 'DELL-XPS-01',
          pricingMode: 'FIXED',
          price: 0, // LỖI: FIXED <= 0
          isDefault: true,
        },
      ],
    }),
  });
  const data1_7_err = await res1_7_err.json();

  auditSteps.push({
    step: 'Mẫu 1: Thử sửa FIXED price = 0 -> Bị từ chối 400',
    method: 'PUT',
    path: `/admin/catalog/products/${id1}`,
    status: res1_7_err.status,
    expectedStatus: 400,
    responseSnippet: data1_7_err,
    pass: res1_7_err.status === 400,
  });

  // =========================================================================
  // SẢN PHẨM 2: 1 CONTACT + ORDER_ON_REQUEST (sample-custom-server)
  // =========================================================================
  console.log('\n--- SAMPLE 2: 1 CONTACT + ORDER_ON_REQUEST ---');

  // 2.1 Tạo và Publish ngay
  const res2_1 = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Server Enterprise Custom',
      slug: 'sample-custom-server',
      status: 'PUBLISHED',
      variants: [
        {
          sku: 'SERVER-01',
          pricingMode: 'CONTACT',
          price: null,
          condition: 'NEW',
          inventoryMode: 'ORDER_ON_REQUEST',
          isDefault: true,
          quantity: 0,
        },
      ],
    }),
  });
  const data2_1 = await res2_1.json();
  const id2 = data2_1.data?.id;

  const dbVar2 = await prisma.productVariant.findFirst({
    where: { productId: id2 },
  });

  auditSteps.push({
    step: 'Mẫu 2: Tạo CONTACT + ORDER_ON_REQUEST quantity 0 -> Publish thành công',
    method: 'POST',
    path: '/admin/catalog/products',
    status: res2_1.status,
    expectedStatus: 201,
    responseSnippet: {
      id: id2,
      pricingMode: dbVar2?.pricingMode,
      price: dbVar2?.price,
    },
    dbState: dbVar2,
    pass:
      res2_1.status === 201 &&
      dbVar2?.pricingMode === 'CONTACT' &&
      dbVar2?.price === null,
  });

  // 2.2 Gọi Cart API kiểm tra: CONTACT bắt buộc bị từ chối
  const res2_2_cart = await fetch(`${BASE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      variantId: dbVar2?.id,
      quantity: 1,
    }),
  });
  const data2_2_cart = await res2_2_cart.json();

  auditSteps.push({
    step: 'Mẫu 2: Gọi Cart API với Variant CONTACT -> Bị từ chối 400',
    method: 'POST',
    path: '/cart/validate-item',
    status: res2_2_cart.status,
    expectedStatus: 400,
    responseSnippet: data2_2_cart,
    pass: res2_2_cart.status === 400,
  });

  // 2.3 Trường hợp lỗi: Thử sửa CONTACT nhưng gửi kèm giá số dương hoặc số 0 -> Phải bị từ chối 400
  const res2_3_err = await fetch(`${BASE_URL}/admin/catalog/products/${id2}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      variants: [
        {
          sku: 'SERVER-01',
          pricingMode: 'CONTACT',
          price: 50000000, // LỖI: CONTACT gửi kèm price
          isDefault: true,
        },
      ],
    }),
  });
  const data2_3_err = await res2_3_err.json();

  auditSteps.push({
    step: 'Mẫu 2: Thử sửa CONTACT với price > 0 -> Bị từ chối 400',
    method: 'PUT',
    path: `/admin/catalog/products/${id2}`,
    status: res2_3_err.status,
    expectedStatus: 400,
    responseSnippet: data2_3_err,
    pass: res2_3_err.status === 400,
  });

  // 2.4 Thử sửa CONTACT với price = 0 -> Phải bị từ chối 400 (Spec: CONTACT price === null, từ chối 0/âm)
  const res2_4_zero = await fetch(`${BASE_URL}/admin/catalog/products/${id2}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      variants: [
        {
          sku: 'SERVER-01',
          pricingMode: 'CONTACT',
          price: 0, // LỖI: CONTACT gửi kèm 0
          isDefault: true,
        },
      ],
    }),
  });
  const data2_4_zero = await res2_4_zero.json();

  auditSteps.push({
    step: 'Mẫu 2: Thử sửa CONTACT với price = 0 -> Bị từ chối 400 (Từ chối giá 0 cho CONTACT)',
    method: 'PUT',
    path: `/admin/catalog/products/${id2}`,
    status: res2_4_zero.status,
    expectedStatus: 400,
    responseSnippet: data2_4_zero,
    pass: res2_4_zero.status === 400,
  });

  // =========================================================================
  // SẢN PHẨM 3: Option 8GB/16GB và 2 Variant (sample-ram-corsair)
  // =========================================================================
  console.log('\n--- SAMPLE 3: OPTION 8GB/16GB VÀ 2 VARIANT ---');

  // 3.1 Tạo và Publish
  const res3_1 = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'RAM Corsair Vengeance DDR5',
      slug: 'sample-ram-corsair',
      status: 'PUBLISHED',
      options: [
        {
          name: 'Dung Lượng',
          values: ['8GB', '16GB'],
        },
      ],
      variants: [
        {
          sku: 'CORSAIR-8GB',
          pricingMode: 'FIXED',
          price: 950000,
          isDefault: true,
          inventoryMode: 'TRACKED',
          quantity: 20,
          optionValues: [{ optionName: 'Dung Lượng', value: '8GB' }],
        },
        {
          sku: 'CORSAIR-16GB',
          pricingMode: 'FIXED',
          price: 1800000,
          isDefault: false,
          inventoryMode: 'TRACKED',
          quantity: 12,
          optionValues: [{ optionName: 'Dung Lượng', value: '16GB' }],
        },
      ],
    }),
  });
  const data3_1 = await res3_1.json();
  const id3 = data3_1.data?.id;

  const dbOptions3 = await prisma.productOption.findMany({
    where: { productId: id3 },
    include: { values: true },
  });
  const dbVariants3 = await prisma.productVariant.findMany({
    where: { productId: id3 },
    include: { optionValues: { include: { value: true } } },
  });

  auditSteps.push({
    step: 'Mẫu 3: Tạo Option 8GB/16GB và 2 Variant -> Publish thành công',
    method: 'POST',
    path: '/admin/catalog/products',
    status: res3_1.status,
    expectedStatus: 201,
    responseSnippet: {
      id: id3,
      optionsCount: dbOptions3.length,
      variantsCount: dbVariants3.length,
    },
    dbState: { options: dbOptions3, variants: dbVariants3 },
    pass:
      res3_1.status === 201 &&
      dbOptions3.length === 1 &&
      dbVariants3.length === 2,
  });

  // 3.2 Tải lại Admin: Kiểm tra ánh xạ optionValues của cả 2 variant
  const res3_2 = await fetch(`${BASE_URL}/admin/catalog/products/${id3}`, {
    headers: authHeaders,
  });
  const data3_2 = await res3_2.json();

  const optValsLoaded = data3_2.data?.variants?.map((v: any) => ({
    sku: v.sku,
    optValue: v.optionValues?.[0]?.value?.value,
  }));

  auditSteps.push({
    step: 'Mẫu 3: Admin tải lại kiểm tra ánh xạ optionValues',
    method: 'GET',
    path: `/admin/catalog/products/${id3}`,
    status: res3_2.status,
    expectedStatus: 200,
    responseSnippet: optValsLoaded,
    pass:
      res3_2.status === 200 &&
      optValsLoaded?.[0]?.optValue === '8GB' &&
      optValsLoaded?.[1]?.optValue === '16GB',
  });

  // 3.3 Trường hợp lỗi: Sửa cố tình tạo 2 Variant trùng Option "8GB" -> Bị từ chối và Rollback
  const res3_3_dup = await fetch(`${BASE_URL}/admin/catalog/products/${id3}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      variants: [
        {
          sku: 'CORSAIR-8GB-1',
          pricingMode: 'FIXED',
          price: 950000,
          isDefault: true,
          optionValues: [{ optionName: 'Dung Lượng', value: '8GB' }],
        },
        {
          sku: 'CORSAIR-8GB-2',
          pricingMode: 'FIXED',
          price: 1100000,
          isDefault: false,
          optionValues: [{ optionName: 'Dung Lượng', value: '8GB' }], // TRÙNG 8GB!
        },
      ],
    }),
  });
  const data3_3_dup = await res3_3_dup.json();

  // Kiểm tra DB sau lỗi: các variant cũ CORSAIR-8GB và CORSAIR-16GB vẫn nguyên vẹn
  const dbVariantsAfterRollback = await prisma.productVariant.findMany({
    where: { productId: id3 },
    select: { sku: true },
  });

  const rollbackOk =
    dbVariantsAfterRollback.length === 2 &&
    dbVariantsAfterRollback.some((v) => v.sku === 'CORSAIR-8GB') &&
    dbVariantsAfterRollback.some((v) => v.sku === 'CORSAIR-16GB');

  auditSteps.push({
    step: 'Mẫu 3: Thử sửa 2 Variant trùng option -> Bị từ chối 400 & Rollback DB toàn vẹn',
    method: 'PUT',
    path: `/admin/catalog/products/${id3}`,
    status: res3_3_dup.status,
    expectedStatus: 400,
    responseSnippet: data3_3_dup,
    dbState: dbVariantsAfterRollback,
    pass: res3_3_dup.status === 400 && rollbackOk,
  });

  // =========================================================================
  // TỔNG KẾT
  // =========================================================================
  console.log('\n======================================================');
  console.log('--- 3 SAMPLE PRODUCTS AUDIT COMPLETED ---');
  console.log('======================================================');

  let passed = 0;
  for (const s of auditSteps) {
    const icon = s.pass ? '✅ PASS' : '❌ FAIL';
    if (s.pass) passed++;
    console.log(
      `${icon} [${s.step}] Status: ${s.status} (Expected ${s.expectedStatus})`,
    );
  }
  console.log(`\nTOTAL: ${passed}/${auditSteps.length} PASSED`);

  const fs = await import('fs');
  fs.writeFileSync(
    'C:/Users/X/.gemini/antigravity-ide/brain/6014d089-2f04-47ba-b91f-521909843ba4/scratch/audit_samples_results.json',
    JSON.stringify(auditSteps, null, 2),
  );

  await prisma.$disconnect();
}

runAudit().catch(async (e) => {
  console.error('Audit run error:', e);
  await prisma.$disconnect();
  process.exit(1);
});
