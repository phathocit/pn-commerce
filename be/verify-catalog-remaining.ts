import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');
const adminPassword = process.env.PNTECH_ADMIN_PASSWORD;
if (!adminPassword) throw new Error('PNTECH_ADMIN_PASSWORD is required');
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const BE_URL = 'http://localhost:3002/api/v1';
const FE_URL = 'http://localhost:3001';

async function main() {
  console.log('=== BẮT ĐẦU KIỂM THỬ XÁC MINH CÁC ĐIỂM CÒN THIẾU CATALOG V2.1 ===\n');

  // Lấy admin token
  const loginRes = await fetch(`${BE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@vnxtech.vn', password: adminPassword }),
  });
  const loginData = await loginRes.json();
  const token = loginData.data?.accessToken;
  if (!token) throw new Error('Cannot login admin');

  // =========================================================================
  // 1. C04: Publish Guard
  // =========================================================================
  console.log('--- 1. KIỂM THỬ C04: PUBLISH GUARD ---');

  // 1a. CONTACT có price khác null (ví dụ: price = 100000)
  const c04ContactPayload = {
    name: 'Test C04 Contact Price Not Null',
    slug: `test-c04-contact-${Date.now()}`,
    status: 'PUBLISHED',
    variants: [
      {
        sku: `C04-CONTACT-${Date.now()}`,
        pricingMode: 'CONTACT',
        price: 100000, // Sai quy tắc
        condition: 'NEW',
        inventoryMode: 'ORDER_ON_REQUEST',
        quantity: 0,
        isDefault: true,
      },
    ],
  };
  const c04ContactRes = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(c04ContactPayload),
  });
  const c04ContactData = await c04ContactRes.json();
  console.log('\n[1a] CONTACT price != null:');
  console.log(`Payload:`, JSON.stringify(c04ContactPayload, null, 2));
  console.log(`HTTP Status:`, c04ContactRes.status);
  console.log(`Response:`, JSON.stringify(c04ContactData, null, 2));

  // 1b. TRACKED có quantity âm (ví dụ: quantity = -5)
  const c04TrackedNegQtyPayload = {
    name: 'Test C04 Tracked Negative Qty',
    slug: `test-c04-negqty-${Date.now()}`,
    status: 'PUBLISHED',
    variants: [
      {
        sku: `C04-NEGQTY-${Date.now()}`,
        pricingMode: 'FIXED',
        price: 50000,
        condition: 'NEW',
        inventoryMode: 'TRACKED',
        quantity: -5, // Sai quy tắc
        isDefault: true,
      },
    ],
  };
  const c04TrackedNegQtyRes = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(c04TrackedNegQtyPayload),
  });
  const c04TrackedNegQtyData = await c04TrackedNegQtyRes.json();
  console.log('\n[1b] TRACKED quantity < 0:');
  console.log(`Payload:`, JSON.stringify(c04TrackedNegQtyPayload, null, 2));
  console.log(`HTTP Status:`, c04TrackedNegQtyRes.status);
  console.log(`Response:`, JSON.stringify(c04TrackedNegQtyData, null, 2));

  // 1c. TRACKED có reservedQuantity âm (ví dụ: reservedQuantity = -2)
  const c04TrackedNegResQtyPayload = {
    name: 'Test C04 Tracked Negative ResQty',
    slug: `test-c04-negresqty-${Date.now()}`,
    status: 'PUBLISHED',
    variants: [
      {
        sku: `C04-NEGRESQTY-${Date.now()}`,
        pricingMode: 'FIXED',
        price: 50000,
        condition: 'NEW',
        inventoryMode: 'TRACKED',
        quantity: 10,
        reservedQuantity: -2, // Sai quy tắc
        isDefault: true,
      },
    ],
  };
  const c04TrackedNegResQtyRes = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(c04TrackedNegResQtyPayload),
  });
  const c04TrackedNegResQtyData = await c04TrackedNegResQtyRes.json();
  console.log('\n[1c] TRACKED reservedQuantity < 0:');
  console.log(`Payload:`, JSON.stringify(c04TrackedNegResQtyPayload, null, 2));
  console.log(`HTTP Status:`, c04TrackedNegResQtyRes.status);
  console.log(`Response:`, JSON.stringify(c04TrackedNegResQtyData, null, 2));

  // =========================================================================
  // 2. C05: Tồn kho trên endpoint thực tế POST /api/v1/cart/validate-item
  // =========================================================================
  console.log('\n--- 2. KIỂM THỬ C05: QUY TẮC TỒN KHO TRÊN CART/VALIDATE-ITEM ---');

  // 2a. Tạo variant TRACKED có tồn kho = 0
  const c05TrackedZeroSlug = `test-c05-tracked0-${Date.now()}`;
  const c05TrackedZeroCreate = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Test C05 Tracked Kho 0',
      slug: c05TrackedZeroSlug,
      status: 'PUBLISHED',
      variants: [
        {
          sku: `C05-TR0-${Date.now()}`,
          pricingMode: 'FIXED',
          price: 120000,
          condition: 'NEW',
          inventoryMode: 'TRACKED',
          quantity: 0,
          isDefault: true,
        },
      ],
    }),
  });
  const c05TrackedZeroProd = await (
    await fetch(`${BE_URL}/catalog/products/${c05TrackedZeroSlug}`)
  ).json();
  const c05TrackedZeroVariantId = c05TrackedZeroProd.data?.variants?.[0]?.id;

  // Thử validate-item với variant TRACKED kho 0
  const c05TrackedValidateRes = await fetch(`${BE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ variantId: c05TrackedZeroVariantId, quantity: 1 }),
  });
  const c05TrackedValidateData = await c05TrackedValidateRes.json();
  console.log('\n[2a] TRACKED hết hàng (kho = 0, validate qty = 1):');
  console.log(`Request: POST ${BE_URL}/cart/validate-item { variantId: "${c05TrackedZeroVariantId}", quantity: 1 }`);
  console.log(`HTTP Status:`, c05TrackedValidateRes.status);
  console.log(`Response:`, JSON.stringify(c05TrackedValidateData, null, 2));

  // 2b. Tạo variant ORDER_ON_REQUEST có tồn kho = 0
  const c05OorZeroSlug = `test-c05-oor0-${Date.now()}`;
  const c05OorZeroCreate = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Test C05 OOR Kho 0',
      slug: c05OorZeroSlug,
      status: 'PUBLISHED',
      variants: [
        {
          sku: `C05-OOR0-${Date.now()}`,
          pricingMode: 'FIXED',
          price: 150000,
          condition: 'NEW',
          inventoryMode: 'ORDER_ON_REQUEST',
          quantity: 0,
          isDefault: true,
        },
      ],
    }),
  });
  const c05OorZeroProd = await (
    await fetch(`${BE_URL}/catalog/products/${c05OorZeroSlug}`)
  ).json();
  const c05OorZeroVariantId = c05OorZeroProd.data?.variants?.[0]?.id;

  // Thử validate-item với variant ORDER_ON_REQUEST kho 0
  const c05OorValidateRes = await fetch(`${BE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ variantId: c05OorZeroVariantId, quantity: 2 }),
  });
  const c05OorValidateData = await c05OorValidateRes.json();
  console.log('\n[2b] ORDER_ON_REQUEST kho = 0 (validate qty = 2):');
  console.log(`Request: POST ${BE_URL}/cart/validate-item { variantId: "${c05OorZeroVariantId}", quantity: 2 }`);
  console.log(`HTTP Status:`, c05OorValidateRes.status);
  console.log(`Response:`, JSON.stringify(c05OorValidateData, null, 2));

  // =========================================================================
  // 3. C06: Thử tạo Product với slug đang thuộc SeoRoute REDIRECT lịch sử
  // =========================================================================
  console.log('\n--- 3. KIỂM THỬ C06: TẠO PRODUCT VỚI SLUG THUỘC SEOROUTE REDIRECT LỊCH SỬ ---');

  // 3a. Tạo Product A
  const slugA = `test-c06-route-a-${Date.now()}`;
  const slugB = `test-c06-route-b-${Date.now()}`;
  const prodARes = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Test C06 Route A',
      slug: slugA,
      status: 'PUBLISHED',
      variants: [
        {
          sku: `SKU-C06-A-${Date.now()}`,
          pricingMode: 'FIXED',
          price: 80000,
          inventoryMode: 'TRACKED',
          quantity: 10,
          isDefault: true,
        },
      ],
    }),
  });
  const prodAData = await prodARes.json();
  const prodAId = prodAData.data?.id;

  // 3b. Cập nhật slug từ A sang B (A trở thành REDIRECT trỏ về B)
  const updateToBRes = await fetch(`${BE_URL}/admin/catalog/products/${prodAId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      slug: slugB,
    }),
  });
  const updateToBData = await updateToBRes.json();

  // Kiểm tra SeoRoute trong DB cho slugA
  const routeAInDb = await prisma.seoRoute.findUnique({
    where: { path: `/${slugA}/` },
  });
  console.log('\n[3a] Trạng thái SeoRoute của slugA trong DB:');
  console.log(JSON.stringify(routeAInDb, null, 2));

  // Kiểm tra HTTP 301 qua Frontend cho slugA (không follow redirect)
  const feRedirectCheck = await fetch(`${FE_URL}/${slugA}/`, {
    redirect: 'manual',
  });
  console.log(`[3b] Frontend HTTP check cho /${slugA}/:`);
  console.log(`HTTP Status:`, feRedirectCheck.status);
  console.log(`Location Header:`, feRedirectCheck.headers.get('location'));

  // 3c. Thử TẠO một Product MỚI với slug đúng bằng slugA (đang là REDIRECT lịch sử)
  const conflictPayload = {
    name: 'Sản phẩm Cố Tình Chiếm Slug Redirect',
    slug: slugA,
    status: 'PUBLISHED',
    variants: [
      {
        sku: `SKU-CONFLICT-${Date.now()}`,
        pricingMode: 'FIXED',
        price: 99000,
        inventoryMode: 'TRACKED',
        quantity: 5,
        isDefault: true,
      },
    ],
  };
  const conflictCreateRes = await fetch(`${BE_URL}/admin/catalog/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(conflictPayload),
  });
  const conflictCreateData = await conflictCreateRes.json();
  console.log('\n[3c] Thử tạo Product mới với slugA đang là REDIRECT:');
  console.log(`Request: POST ${BE_URL}/admin/catalog/products slug="${slugA}"`);
  console.log(`HTTP Status:`, conflictCreateRes.status);
  console.log(`Response:`, JSON.stringify(conflictCreateData, null, 2));

  // 3d. Kiểm tra lại: Route 301 cũ vẫn hoạt động, không bị ghi đè!
  const feRedirectAfter = await fetch(`${FE_URL}/${slugA}/`, {
    redirect: 'manual',
  });
  console.log('\n[3d] Kiểm tra lại Route 301 của slugA sau khi tạo product bị từ chối:');
  console.log(`HTTP Status:`, feRedirectAfter.status);
  console.log(`Location Header:`, feRedirectAfter.headers.get('location'));

  // =========================================================================
  // 4. Đối chiếu source/controller và route runtime: /cart/items vs /cart/validate-item
  // =========================================================================
  console.log('\n--- 4. ĐỐI CHIẾU SOURCE/CONTROLLER VÀ ROUTE RUNTIME ---');

  // 4a. Kiểm tra endpoint /cart/items có tồn tại không
  const itemsCheckRes = await fetch(`${BE_URL}/cart/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ variantId: 'some-id', quantity: 1 }),
  });
  const itemsCheckData = await itemsCheckRes.json();
  console.log('\n[4a] Kiểm tra POST /api/v1/cart/items:');
  console.log(`HTTP Status:`, itemsCheckRes.status);
  console.log(`Response:`, JSON.stringify(itemsCheckData, null, 2));

  // 4b. Lấy 1 variant CONTACT (Gigabyte) và gửi POST /api/v1/cart/validate-item
  const gigaProd = await (
    await fetch(`${BE_URL}/catalog/products/o-cung-ssd-gigabyte-500gb-gen-3-pcie-3-0x4-nvme-1-3-2500e-g325e500g`)
  ).json();
  const gigaVariantId = gigaProd.data?.variants?.[0]?.id;

  const validateContactRes = await fetch(`${BE_URL}/cart/validate-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ variantId: gigaVariantId, quantity: 1 }),
  });
  const validateContactData = await validateContactRes.json();
  console.log('\n[4b] Kiểm tra POST /api/v1/cart/validate-item với variant CONTACT:');
  console.log(`Payload: { variantId: "${gigaVariantId}", quantity: 1 }`);
  console.log(`HTTP Status:`, validateContactRes.status);
  console.log(`Response:`, JSON.stringify(validateContactData, null, 2));

  // Dọn dẹp các sản phẩm test
  try {
    if (c05TrackedZeroProd?.data?.id) {
      await fetch(`${BE_URL}/admin/catalog/products/${c05TrackedZeroProd.data.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    if (c05OorZeroProd?.data?.id) {
      await fetch(`${BE_URL}/admin/catalog/products/${c05OorZeroProd.data.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    if (prodAId) {
      await fetch(`${BE_URL}/admin/catalog/products/${prodAId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  } catch {}

  console.log('\n=== HOÀN TẤT KIỂM THỬ XÁC MINH ===');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
