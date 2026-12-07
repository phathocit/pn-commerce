import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as dotenv from 'dotenv';
dotenv.config();

const BASE_URL = 'http://localhost:3002/api/v1';
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

interface TestReportItem {
  group: string;
  name: string;
  request: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: any;
  };
  response: {
    status: number;
    data: any;
  };
  dbState?: any;
  pass: boolean;
  notes?: string;
}

const reports: TestReportItem[] = [];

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
  if (!res.ok || !data.data?.accessToken) {
    throw new Error(`Login admin failed: ${JSON.stringify(data)}`);
  }
  return data.data.accessToken;
}

async function cleanupTestData() {
  console.log('Cleaning up old test artifacts in DB...');
  const testSlugs = [
    'test-slug-a',
    'test-slug-b',
    'test-slug-c',
    'test-cat-conflict',
    'test-prod-for-cat',
    'test-contact-prod',
    'test-multi-var-rollback',
    'test-draft-prod',
    'test-soft-del-prod',
    'test-var-inactive-prod',
  ];

  await prisma.seoRoute.deleteMany({
    where: {
      path: { in: testSlugs.map((s) => `/${s}/`) },
    },
  });

  const products = await prisma.product.findMany({
    where: { slug: { in: testSlugs } },
    select: { id: true },
  });
  const pIds = products.map((p) => p.id);

  if (pIds.length > 0) {
    const variants = await prisma.productVariant.findMany({
      where: { productId: { in: pIds } },
      select: { id: true },
    });
    const vIds = variants.map((v) => v.id);

    await prisma.variantOptionValue.deleteMany({ where: { variantId: { in: vIds } } });
    await prisma.inventory.deleteMany({ where: { variantId: { in: vIds } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: pIds } } });
    await prisma.productOptionValue.deleteMany({
      where: { option: { productId: { in: pIds } } },
    });
    await prisma.productOption.deleteMany({ where: { productId: { in: pIds } } });
    await prisma.productImage.deleteMany({ where: { productId: { in: pIds } } });
    await prisma.productCategory.deleteMany({ where: { productId: { in: pIds } } });
    await prisma.seoRoute.deleteMany({ where: { targetId: { in: pIds } } });
    await prisma.product.deleteMany({ where: { id: { in: pIds } } });
  }

  await prisma.seoRoute.deleteMany({
    where: {
      path: { in: ['/test-cat-conflict/', '/test-prod-for-cat/'] },
    },
  });

  await prisma.category.deleteMany({
    where: { slug: { in: ['test-cat-conflict', 'test-prod-for-cat'] } },
  });
}

async function run() {
  console.log('--- STARTING CATALOG V2.1 COMPREHENSIVE VERIFICATION ---');
  await cleanupTestData();

  const token = await loginAdmin();
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // =========================================================================
  // NHÓM 1: Đổi slug A -> B -> C và Xung đột SeoRoute/Category
  // =========================================================================
  console.log('\n--- NHÓM 1: ĐỔI SLUG A -> B -> C & XUNG ĐỘT SEOROUTE/CATEGORY ---');

  // 1.1 Tạo Product với slug A (test-slug-a) - PUBLISHED
  const createA = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Product Slug A',
      slug: 'test-slug-a',
      status: 'PUBLISHED',
      variants: [
        {
          sku: 'SKU-A',
          pricingMode: 'FIXED',
          price: 100000,
          isDefault: true,
          inventoryMode: 'ORDER_ON_REQUEST',
        },
      ],
    }),
  });
  const dataA = await createA.json();
  const prodId = dataA.data?.id;

  const dbSeoA = await prisma.seoRoute.findUnique({
    where: { path: '/test-slug-a/' },
  });

  reports.push({
    group: 'Nhóm 1: Slug & SeoRoute',
    name: '1.1 Tạo Product slug A (PUBLISHED) -> Kiểm tra SeoRoute Canonical',
    request: { method: 'POST', url: '/admin/catalog/products', body: { slug: 'test-slug-a' } },
    response: { status: createA.status, data: dataA },
    dbState: dbSeoA,
    pass: createA.status === 201 && dbSeoA?.kind === 'CANONICAL' && dbSeoA?.targetId === prodId,
  });

  // 1.2 Đổi slug sang B (test-slug-b)
  const updateB = await fetch(`${BASE_URL}/admin/catalog/products/${prodId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      slug: 'test-slug-b',
    }),
  });
  const dataB = await updateB.json();

  const dbSeoRoutesAfterB = await prisma.seoRoute.findMany({
    where: { path: { in: ['/test-slug-a/', '/test-slug-b/'] } },
    orderBy: { path: 'asc' },
  });

  const seoA_afterB = dbSeoRoutesAfterB.find((r) => r.path === '/test-slug-a/');
  const seoB_afterB = dbSeoRoutesAfterB.find((r) => r.path === '/test-slug-b/');

  reports.push({
    group: 'Nhóm 1: Slug & SeoRoute',
    name: '1.2 Đổi slug A -> B -> Kiểm tra Canonical B và Redirect 301 A -> B',
    request: { method: 'PUT', url: `/admin/catalog/products/${prodId}`, body: { slug: 'test-slug-b' } },
    response: { status: updateB.status, data: dataB },
    dbState: dbSeoRoutesAfterB,
    pass:
      updateB.status === 200 &&
      seoB_afterB?.kind === 'CANONICAL' &&
      seoA_afterB?.kind === 'REDIRECT' &&
      seoA_afterB?.targetPath === '/test-slug-b/',
  });

  // 1.3 Đổi slug sang C (test-slug-c) -> Kiểm tra Không có Redirect Chain (Cả A và B đều trỏ thẳng về C)
  const updateC = await fetch(`${BASE_URL}/admin/catalog/products/${prodId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      slug: 'test-slug-c',
    }),
  });
  const dataC = await updateC.json();

  const dbSeoRoutesAfterC = await prisma.seoRoute.findMany({
    where: { path: { in: ['/test-slug-a/', '/test-slug-b/', '/test-slug-c/'] } },
    orderBy: { path: 'asc' },
  });

  const seoA_afterC = dbSeoRoutesAfterC.find((r) => r.path === '/test-slug-a/');
  const seoB_afterC = dbSeoRoutesAfterC.find((r) => r.path === '/test-slug-b/');
  const seoC_afterC = dbSeoRoutesAfterC.find((r) => r.path === '/test-slug-c/');

  reports.push({
    group: 'Nhóm 1: Slug & SeoRoute',
    name: '1.3 Đổi slug B -> C -> Kiểm tra C canonical, A & B redirect thẳng tới C (No chain)',
    request: { method: 'PUT', url: `/admin/catalog/products/${prodId}`, body: { slug: 'test-slug-c' } },
    response: { status: updateC.status, data: dataC },
    dbState: dbSeoRoutesAfterC,
    pass:
      updateC.status === 200 &&
      seoC_afterC?.kind === 'CANONICAL' &&
      seoB_afterC?.kind === 'REDIRECT' &&
      seoB_afterC?.targetPath === '/test-slug-c/' &&
      seoA_afterC?.kind === 'REDIRECT' &&
      seoA_afterC?.targetPath === '/test-slug-c/', // Chống redirect chain!
  });

  // 1.4 Xung đột: Tạo Category trùng slug với Product C ('test-slug-c')
  const createCatConflict = await fetch(`${BASE_URL}/catalog/categories`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Category Conflict Test',
      slug: 'test-slug-c',
    }),
  });
  const dataCatConflict = await createCatConflict.json();

  reports.push({
    group: 'Nhóm 1: Slug & SeoRoute',
    name: '1.4 Tạo Category trùng slug với Product hiện tại -> Phải bị từ chối 409 Conflict',
    request: { method: 'POST', url: '/catalog/categories', body: { slug: 'test-slug-c' } },
    response: { status: createCatConflict.status, data: dataCatConflict },
    pass: createCatConflict.status === 409,
    notes: 'Bắt lỗi xung đột SLUG_EXISTS thành công',
  });

  // 1.5 Xung đột: Tạo Category hợp lệ ('test-cat-conflict'), sau đó thử tạo Product trùng slug này
  const createCatValid = await fetch(`${BASE_URL}/catalog/categories`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Valid Category',
      slug: 'test-cat-conflict',
    }),
  });
  const dataCatValid = await createCatValid.json();

  const createProdWithCatSlug = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Product With Category Slug',
      slug: 'test-cat-conflict',
      status: 'PUBLISHED',
      variants: [{ isDefault: true, pricingMode: 'FIXED', price: 100000 }],
    }),
  });
  const dataProdWithCatSlug = await createProdWithCatSlug.json();

  reports.push({
    group: 'Nhóm 1: Slug & SeoRoute',
    name: '1.5 Tạo Product trùng slug với Category hiện có -> Phải bị từ chối 409 Conflict',
    request: { method: 'POST', url: '/admin/catalog/products', body: { slug: 'test-cat-conflict' } },
    response: { status: createProdWithCatSlug.status, data: dataProdWithCatSlug },
    pass: createProdWithCatSlug.status === 409,
    notes: 'Bắt lỗi xung đột Category slug thành công',
  });

  // 1.6 Xung đột: Thử đổi slug thành đường dẫn hệ thống đã bảo lưu ('san-pham')
  const updateReservedSlug = await fetch(`${BASE_URL}/admin/catalog/products/${prodId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      slug: 'san-pham',
    }),
  });
  const dataReservedSlug = await updateReservedSlug.json();

  reports.push({
    group: 'Nhóm 1: Slug & SeoRoute',
    name: '1.6 Đổi slug thành đường dẫn hệ thống bảo lưu (san-pham) -> Phải bị từ chối 400 Bad Request',
    request: { method: 'PUT', url: `/admin/catalog/products/${prodId}`, body: { slug: 'san-pham' } },
    response: { status: updateReservedSlug.status, data: dataReservedSlug },
    pass: updateReservedSlug.status === 400,
  });

  // =========================================================================
  // NHÓM 2: CONTACT gọi Cart API trực tiếp
  // =========================================================================
  console.log('\n--- NHÓM 2: CONTACT GỌI CART API TRỰC TIẾP ---');

  // Tạo Product có 3 variants:
  // V1: CONTACT, price null, ORDER_ON_REQUEST, quantity 0
  // V2: FIXED, price 500000, TRACKED, quantity 0
  // V3: FIXED, price 600000, ORDER_ON_REQUEST, quantity 0
  const createContactProduct = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Product Pricing & Stock Test',
      slug: 'test-contact-prod',
      status: 'PUBLISHED',
      variants: [
        {
          sku: 'VAR-CONTACT',
          pricingMode: 'CONTACT',
          price: null,
          isDefault: true,
          inventoryMode: 'ORDER_ON_REQUEST',
          quantity: 0,
        },
        {
          sku: 'VAR-FIXED-TRACKED-OUT',
          pricingMode: 'FIXED',
          price: 500000,
          isDefault: false,
          inventoryMode: 'TRACKED',
          quantity: 0,
        },
        {
          sku: 'VAR-FIXED-ON-REQUEST',
          pricingMode: 'FIXED',
          price: 600000,
          isDefault: false,
          inventoryMode: 'ORDER_ON_REQUEST',
          quantity: 0,
        },
      ],
    }),
  });
  const dataContactProd = await createContactProduct.json();
  const contactProdDb = await prisma.product.findUnique({
    where: { slug: 'test-contact-prod' },
    include: { variants: true },
  });

  const vContact = contactProdDb?.variants.find((v) => v.sku === 'VAR-CONTACT');
  const vTrackedOut = contactProdDb?.variants.find((v) => v.sku === 'VAR-FIXED-TRACKED-OUT');
  const vOnRequest = contactProdDb?.variants.find((v) => v.sku === 'VAR-FIXED-ON-REQUEST');

  // 2.1 Gọi Cart API với Variant CONTACT -> Bị từ chối
  const addContactToCart = await fetch(`${BASE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      variantId: vContact?.id,
      quantity: 1,
    }),
  });
  const dataAddContact = await addContactToCart.json();

  reports.push({
    group: 'Nhóm 2: CONTACT & Cart',
    name: '2.1 Thêm Variant CONTACT vào Giỏ hàng -> Backend từ chối 400 Bad Request',
    request: { method: 'POST', url: '/cart/validate-item', body: { variantId: vContact?.id, quantity: 1 } },
    response: { status: addContactToCart.status, data: dataAddContact },
    pass: addContactToCart.status === 400,
    notes: 'Chặn CONTACT thành công đúng spec C03',
  });

  // 2.2 Gọi Cart API với TRACKED tồn kho = 0 -> Bị từ chối do hết hàng
  const addTrackedOutToCart = await fetch(`${BASE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      variantId: vTrackedOut?.id,
      quantity: 1,
    }),
  });
  const dataTrackedOut = await addTrackedOutToCart.json();

  reports.push({
    group: 'Nhóm 2: CONTACT & Cart',
    name: '2.2 Thêm Variant TRACKED với tồn kho = 0 vào Giỏ hàng -> Backend từ chối 400 (Hết hàng)',
    request: { method: 'POST', url: '/cart/validate-item', body: { variantId: vTrackedOut?.id, quantity: 1 } },
    response: { status: addTrackedOutToCart.status, data: dataTrackedOut },
    pass: addTrackedOutToCart.status === 400,
    notes: 'Bắt lỗi PRODUCT_OUT_OF_STOCK đúng spec C05',
  });

  // 2.3 Gọi Cart API với ORDER_ON_REQUEST có giá FIXED và tồn kho = 0 -> Hợp lệ
  const addOnRequestToCart = await fetch(`${BASE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      variantId: vOnRequest?.id,
      quantity: 1,
    }),
  });
  const dataOnRequest = await addOnRequestToCart.json();

  reports.push({
    group: 'Nhóm 2: CONTACT & Cart',
    name: '2.3 Thêm Variant ORDER_ON_REQUEST FIXED vào Giỏ hàng dù tồn kho = 0 -> Hợp lệ 201 Created',
    request: { method: 'POST', url: '/cart/validate-item', body: { variantId: vOnRequest?.id, quantity: 1 } },
    response: { status: addOnRequestToCart.status, data: dataOnRequest },
    pass: addOnRequestToCart.status === 201 && dataOnRequest.data?.valid === true,
    notes: 'Đúng theo C03 và C05: ORDER_ON_REQUEST passes stock check if FIXED',
  });

  // =========================================================================
  // NHÓM 3: Sửa Product nhiều Variant và Rollback
  // =========================================================================
  console.log('\n--- NHÓM 3: SỬA PRODUCT NHIỀU VARIANT VÀ ROLLBACK ---');

  // Tạo Product có 2 variants với Option "Dung Lượng" (8GB, 16GB)
  const createMultiVar = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Product Multi Variants Test',
      slug: 'test-multi-var-rollback',
      status: 'PUBLISHED',
      options: [
        {
          name: 'Dung Lượng',
          values: ['8GB', '16GB'],
        },
      ],
      variants: [
        {
          sku: 'RAM-8GB',
          pricingMode: 'FIXED',
          price: 800000,
          isDefault: true,
          inventoryMode: 'TRACKED',
          quantity: 10,
          optionValues: [{ optionName: 'Dung Lượng', value: '8GB' }],
        },
        {
          sku: 'RAM-16GB',
          pricingMode: 'FIXED',
          price: 1500000,
          isDefault: false,
          inventoryMode: 'TRACKED',
          quantity: 5,
          optionValues: [{ optionName: 'Dung Lượng', value: '16GB' }],
        },
      ],
    }),
  });
  const dataMultiVar = await createMultiVar.json();
  const multiVarId = dataMultiVar.data?.id;

  // Lấy snapshot DB trước khi update lỗi
  const snapshotBefore = await prisma.product.findUnique({
    where: { id: multiVarId },
    include: {
      variants: { include: { optionValues: true, inventories: true } },
      options: { include: { values: true } },
    },
  });

  // 3.1 Cố tình gửi update vi phạm: 2 Variant trùng tổ hợp Options ('8GB' và '8GB')
  const updateDuplicateOption = await fetch(`${BASE_URL}/admin/catalog/products/${multiVarId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      variants: [
        {
          sku: 'RAM-8GB-V1',
          pricingMode: 'FIXED',
          price: 800000,
          isDefault: true,
          inventoryMode: 'TRACKED',
          quantity: 10,
          optionValues: [{ optionName: 'Dung Lượng', value: '8GB' }],
        },
        {
          sku: 'RAM-8GB-V2',
          pricingMode: 'FIXED',
          price: 900000,
          isDefault: false,
          inventoryMode: 'TRACKED',
          quantity: 5,
          optionValues: [{ optionName: 'Dung Lượng', value: '8GB' }], // TRÙNG TỔ HỢP!
        },
      ],
    }),
  });
  const dataDupOption = await updateDuplicateOption.json();

  // Kiểm tra DB sau khi update bị lỗi
  const snapshotAfterDup = await prisma.product.findUnique({
    where: { id: multiVarId },
    include: {
      variants: { include: { optionValues: true, inventories: true } },
      options: { include: { values: true } },
    },
  });

  const variantsEqualBeforeAfter =
    snapshotBefore?.variants.length === snapshotAfterDup?.variants.length &&
    snapshotBefore?.variants[0].sku === snapshotAfterDup?.variants[0].sku &&
    snapshotBefore?.variants[1].sku === snapshotAfterDup?.variants[1].sku;

  reports.push({
    group: 'Nhóm 3: Multi-variants & Rollback',
    name: '3.1 Sửa Product với 2 Variant trùng tổ hợp Options -> Lỗi 400 & Rollback DB hoàn toàn',
    request: { method: 'PUT', url: `/admin/catalog/products/${multiVarId}`, body: 'Duplicate option combinations' },
    response: { status: updateDuplicateOption.status, data: dataDupOption },
    dbState: {
      beforeVariantsCount: snapshotBefore?.variants.length,
      afterVariantsCount: snapshotAfterDup?.variants.length,
      skusUnchanged: variantsEqualBeforeAfter,
    },
    pass: updateDuplicateOption.status === 400 && variantsEqualBeforeAfter,
    notes: 'Dữ liệu variants trong DB không bị thay đổi / ghi đè dở dang',
  });

  // 3.2 Cố tình gửi update vi phạm: 2 Variant cùng đánh dấu isDefault: true
  const updateMultipleDefaults = await fetch(`${BASE_URL}/admin/catalog/products/${multiVarId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      variants: [
        {
          sku: 'RAM-8GB',
          pricingMode: 'FIXED',
          price: 800000,
          isDefault: true,
          inventoryMode: 'TRACKED',
          quantity: 10,
        },
        {
          sku: 'RAM-16GB',
          pricingMode: 'FIXED',
          price: 1500000,
          isDefault: true, // VI PHẠM: 2 DEFAULT VARIANTS!
          inventoryMode: 'TRACKED',
          quantity: 5,
        },
      ],
    }),
  });
  const dataMultiDefaults = await updateMultipleDefaults.json();

  const snapshotAfterMultiDef = await prisma.product.findUnique({
    where: { id: multiVarId },
    include: { variants: true },
  });

  const isDefaultCount = snapshotAfterMultiDef?.variants.filter((v) => v.isDefault).length;

  reports.push({
    group: 'Nhóm 3: Multi-variants & Rollback',
    name: '3.2 Sửa Product với 2 default variants -> Lỗi 400 & Rollback DB',
    request: { method: 'PUT', url: `/admin/catalog/products/${multiVarId}`, body: '2 isDefault: true' },
    response: { status: updateMultipleDefaults.status, data: dataMultiDefaults },
    dbState: {
      defaultVariantsCountInDb: isDefaultCount,
    },
    pass: updateMultipleDefaults.status === 400 && isDefaultCount === 1,
  });

  // =========================================================================
  // NHÓM 4: Public API lọc Draft/deleted/INACTIVE + 404
  // =========================================================================
  console.log('\n--- NHÓM 4: PUBLIC API LỌC DRAFT/DELETED/INACTIVE + 404 ---');

  // 4.1 Tạo Product DRAFT ('test-draft-prod')
  const createDraft = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Product Draft Test',
      slug: 'test-draft-prod',
      status: 'DRAFT',
      variants: [{ isDefault: true, pricingMode: 'FIXED', price: 100000 }],
    }),
  });
  const dataDraft = await createDraft.json();

  // 4.2 Tạo Product PUBLISHED rồi soft-delete ('test-soft-del-prod')
  const createSoftDel = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Product Soft Delete Test',
      slug: 'test-soft-del-prod',
      status: 'PUBLISHED',
      variants: [{ isDefault: true, pricingMode: 'FIXED', price: 200000 }],
    }),
  });
  const dataSoftDel = await createSoftDel.json();
  const softDelId = dataSoftDel.data?.id;

  // Gọi API xoá mềm
  await fetch(`${BASE_URL}/admin/catalog/products/${softDelId}`, {
    method: 'DELETE',
    headers: authHeaders,
  });

  // 4.3 Tạo Product PUBLISHED có 1 Variant ACTIVE và 1 Variant INACTIVE
  const createVarInactive = await fetch(`${BASE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Product With Inactive Variant',
      slug: 'test-var-inactive-prod',
      status: 'PUBLISHED',
      variants: [
        {
          sku: 'VAR-ACTIVE',
          pricingMode: 'FIXED',
          price: 300000,
          isDefault: true,
          status: 'ACTIVE',
        },
        {
          sku: 'VAR-INACTIVE',
          pricingMode: 'FIXED',
          price: 350000,
          isDefault: false,
          status: 'INACTIVE',
        },
      ],
    }),
  });
  const dataVarInactive = await createVarInactive.json();

  // 4.4 Kiểm tra GET /catalog/products (Public list):
  // Không được chứa test-draft-prod, không được chứa test-soft-del-prod
  const getPublicList = await fetch(`${BASE_URL}/catalog/products?limit=100`);
  const dataPublicList = await getPublicList.json();
  const items: any[] = dataPublicList.data?.data || [];

  const hasDraft = items.some((p) => p.slug === 'test-draft-prod');
  const hasSoftDel = items.some((p) => p.slug === 'test-soft-del-prod');
  const foundVarInactiveProd = items.find((p) => p.slug === 'test-var-inactive-prod');
  const inactiveVariantIncluded = foundVarInactiveProd?.variants?.some((v: any) => v.status === 'INACTIVE');

  reports.push({
    group: 'Nhóm 4: Public API & 404',
    name: '4.4 GET /catalog/products -> Lọc bỏ hoàn toàn DRAFT, soft-deleted và variant INACTIVE',
    request: { method: 'GET', url: '/catalog/products?limit=100' },
    response: { status: getPublicList.status, data: { totalReturned: items.length } },
    dbState: {
      hasDraftInList: hasDraft,
      hasSoftDeletedInList: hasSoftDel,
      hasInactiveVariantInList: !!inactiveVariantIncluded,
    },
    pass: getPublicList.status === 200 && !hasDraft && !hasSoftDel && !inactiveVariantIncluded,
  });

  // 4.5 Gọi GET /catalog/products/:slug với slug DRAFT -> Phải trả về 404
  const getDraftDetail = await fetch(`${BASE_URL}/catalog/products/test-draft-prod`);
  const dataDraftDetail = await getDraftDetail.json();

  reports.push({
    group: 'Nhóm 4: Public API & 404',
    name: '4.5 GET /catalog/products/:slug với sản phẩm DRAFT -> Phải trả về đúng 404 Not Found',
    request: { method: 'GET', url: '/catalog/products/test-draft-prod' },
    response: { status: getDraftDetail.status, data: dataDraftDetail },
    pass: getDraftDetail.status === 404,
  });

  // 4.6 Gọi GET /catalog/products/:slug với slug Soft-deleted -> Phải trả về 404
  const getSoftDelDetail = await fetch(`${BASE_URL}/catalog/products/test-soft-del-prod`);
  const dataSoftDelDetail = await getSoftDelDetail.json();

  reports.push({
    group: 'Nhóm 4: Public API & 404',
    name: '4.6 GET /catalog/products/:slug với sản phẩm đã bị soft-delete -> Phải trả về đúng 404 Not Found',
    request: { method: 'GET', url: '/catalog/products/test-soft-del-prod' },
    response: { status: getSoftDelDetail.status, data: dataSoftDelDetail },
    pass: getSoftDelDetail.status === 404,
  });

  // 4.7 Gọi GET /catalog/products/:slug với slug không tồn tại -> Phải trả về 404
  const getNotFoundDetail = await fetch(`${BASE_URL}/catalog/products/slug-khong-ton-tai-12345`);
  const dataNotFoundDetail = await getNotFoundDetail.json();

  reports.push({
    group: 'Nhóm 4: Public API & 404',
    name: '4.7 GET /catalog/products/:slug với slug không tồn tại -> Phải trả về đúng 404 Not Found',
    request: { method: 'GET', url: '/catalog/products/slug-khong-ton-tai-12345' },
    response: { status: getNotFoundDetail.status, data: dataNotFoundDetail },
    pass: getNotFoundDetail.status === 404,
  });

  // =========================================================================
  // TỔNG KẾT BÁO CÁO
  // =========================================================================
  console.log('\n======================================================');
  console.log('--- TEST RESULTS SUMMARY ---');
  console.log('======================================================');

  let passedCount = 0;
  for (const r of reports) {
    const icon = r.pass ? '✅ PASS' : '❌ FAIL';
    if (r.pass) passedCount++;
    console.log(`${icon} [${r.group}] ${r.name}`);
    if (!r.pass) {
      console.log('   Response:', JSON.stringify(r.response));
      console.log('   DB State:', JSON.stringify(r.dbState));
    }
  }

  console.log(`\nTOTAL: ${passedCount}/${reports.length} PASSED`);

  // Lưu file JSON báo cáo chi tiết
  const fs = await import('fs');
  fs.writeFileSync(
    'C:/Users/X/.gemini/antigravity-ide/brain/6014d089-2f04-47ba-b91f-521909843ba4/scratch/verification_results.json',
    JSON.stringify(reports, null, 2),
  );

  await prisma.$disconnect();
}

run().catch(async (e) => {
  console.error('Fatal test error:', e);
  await prisma.$disconnect();
  process.exit(1);
});
