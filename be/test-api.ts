const adminPassword = process.env.PNTECH_ADMIN_PASSWORD;
if (!adminPassword) throw new Error('PNTECH_ADMIN_PASSWORD is required');

const apiUrl = 'http://localhost:3002/api/v1/admin/catalog/products';
const cartApiUrl = 'http://localhost:3002/api/v1/cart/resolve-items';

let cachedAdminToken: string | null = null;

async function getAdminToken() {
  if (cachedAdminToken) return cachedAdminToken;
  const loginRes = await fetch('http://localhost:3002/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@vnxtech.vn', password: adminPassword }),
  });
  if (!loginRes.ok) {
    const err = await loginRes.text();
    throw new Error(`Admin login failed: ${loginRes.status} ${err}`);
  }
  const loginData = await loginRes.json();
  cachedAdminToken = loginData.data?.accessToken || loginData.accessToken;
  if (!cachedAdminToken) {
    throw new Error('No accessToken in login response: ' + JSON.stringify(loginData));
  }
  return cachedAdminToken;
}

async function fetchWithAuth(url: string, options: any = {}) {
  const token = await getAdminToken();

  options.headers = {
    ...options.headers,
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };
  
  const res = await fetch(url, options);
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`API Error: ${res.status} ${err}`);
  }
  return res.json();
}

async function resolveCart(variantId: string) {
  const res = await fetch(cartApiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [{ variantId, quantity: 1 }]
    })
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Cart Resolve Error: ${res.status} ${err}`);
  }
  return res.json();
}

async function run() {
  console.log('====================================================');
  console.log('--- BẮT ĐẦU KIỂM TRA 3 TIÊU CHÍ API BACKEND ---');
  console.log('====================================================\n');
  
  // Product Type: RAM
  const productTypeId = 'cmul13zs80005n4s9piyklgzi';
  // SELECT Definition: Dung lượng RAM
  const defId = 'cmumj84dq00018ws9seg6wroh';
  const defLabel = 'Dung lượng RAM';
  const opt1Id = 'cmumjc0jc00038ws9pjfmnyfw'; // 16GB
  const opt1Val = '16GB';
  const opt2Id = 'cmumjc0dh00028ws9j6m9b3c6'; // 8GB
  const opt2Val = '8GB';

  // NUMBER Definition (Direct input spec to verify deletion on unlink)
  const numDefId = 'cmungov1a000130s94mywd5mi';
  const numVal = 3200;

  const slug = 'test-ram-product-' + Date.now();
  const testSku = 'TEST-RAM-' + Date.now();

  console.log(`[BƯỚC 0] Khởi tạo sản phẩm với RAM 16GB (SELECT) + direct spec 3200 (NUMBER)...`);

  const initialProductData = {
    name: 'Test RAM Product Acceptance',
    slug,
    productTypeId,
    status: 'PUBLISHED',
    inventoryMode: 'TRACKED',
    pricingMode: 'FIXED',
    price: 1500000,
    categories: [],
    images: [],
    options: [],
    variants: [
      {
        sku: testSku,
        pricingMode: 'FIXED',
        price: 1500000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED',
        quantity: 50,
        isDefault: true,
        optionValues: [],
        specifications: [
          {
            specificationDefinitionId: defId,
            specificationOptionId: opt1Id,
            valueText: opt1Val,
          },
          {
            specificationDefinitionId: numDefId,
            valueNumber: numVal,
          },
        ],
      },
    ],
  };

  const createRes = await fetchWithAuth(apiUrl, {
    method: 'POST',
    body: JSON.stringify(initialProductData)
  });
  const productId = createRes.data.id;
  
  const initialData = await fetchWithAuth(`${apiUrl}/${productId}`);
  const initialVariant = initialData.data.variants[0];
  const initialVariantId = initialVariant.id;

  console.log(`=> Đã tạo Product ID: ${productId}`);
  console.log(`=> Initial Variant ID: ${initialVariantId}`);
  console.log(`=> DB Specs ban đầu:`, initialVariant.specifications.map((s: any) => ({
    def: s.specificationDefinitionId,
    opt: s.specificationOptionId,
    num: s.valueNumber
  })));

  // Test 1 (Part A): Resolve cart item before update
  const initialCart = await resolveCart(initialVariantId);
  console.log(`=> Cart resolve ban đầu cho Variant ID:`, initialCart.data.items[0]?.variantId, `(Purchasable: ${initialCart.data.items[0]?.purchasable})`);

  console.log('\n----------------------------------------------------');
  console.log('--- TEST 2: DB CÓ 16GB, BẬT OPTION 8GB & KHÔNG GỬI SPECIFICATIONS ---');
  console.log('----------------------------------------------------');
  
  const updateConflictData = {
    ...initialProductData,
    options: [
      {
        name: defLabel,
        specificationDefinitionId: defId,
        sortOrder: 0,
        values: [
          {
            value: opt2Val, // 8GB
            specificationOptionId: opt2Id,
            sortOrder: 0,
          },
        ],
      },
    ],
    variants: [
      {
        id: initialVariantId,
        sku: testSku,
        pricingMode: 'FIXED',
        price: 1500000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED',
        quantity: 50,
        isDefault: true,
        optionValues: [
          { optionName: defLabel, value: opt2Val }, // 8GB
        ],
        // specifications: omitted -> FE không gửi specifications cho definition được option quản lý
      },
    ],
  };

  let conflictRejected = false;
  try {
    await fetchWithAuth(`${apiUrl}/${productId}`, {
      method: 'PUT',
      body: JSON.stringify(updateConflictData)
    });
    console.log('=> THẤT BẠI: Request xung đột không bị reject!');
  } catch (e: any) {
    conflictRejected = true;
    console.log('=> THÀNH CÔNG: Backend reject xung đột với mã lỗi:');
    console.log('  ', e.message);
  }

  const dbAfterConflict = await fetchWithAuth(`${apiUrl}/${productId}`);
  const variantAfterConflict = dbAfterConflict.data.variants[0];
  const specsAfterConflict = variantAfterConflict.specifications.map((s: any) => ({
    def: s.specificationDefinitionId,
    opt: s.specificationOptionId,
    num: s.valueNumber
  }));
  console.log('=> DB Sau Conflict (Yêu cầu: DB không đổi, vẫn là 16GB + 3200):');
  console.log('  ', specsAfterConflict);
  const conflictDbUnchanged = specsAfterConflict.some((s: any) => s.opt === opt1Id);
  console.log(`=> KẾT QUẢ TEST 2: ${conflictRejected && conflictDbUnchanged ? 'PASS' : 'FAIL'}\n`);

  console.log('----------------------------------------------------');
  console.log('--- TEST 1 & 3: BẬT LIÊN KẾT HỢP LỆ VÀ UNLINK ---');
  console.log('----------------------------------------------------');

  // Bước liên kết hợp lệ: Option mapping = 16GB (trùng khớp giá trị DB)
  console.log('[BƯỚC 1] Bật Option mapping hợp lệ (16GB)...');
  const updateLinkData = JSON.parse(JSON.stringify(updateConflictData));
  updateLinkData.options[0].values[0] = {
    value: opt1Val, // 16GB
    specificationOptionId: opt1Id,
    sortOrder: 0,
  };
  updateLinkData.variants[0].optionValues = [
    { optionName: defLabel, value: opt1Val },
  ];
  // FE lọc bỏ specifications thuộc linked definition
  updateLinkData.variants[0].specifications = [];

  await fetchWithAuth(`${apiUrl}/${productId}`, {
    method: 'PUT',
    body: JSON.stringify(updateLinkData)
  });

  const dbLinked = await fetchWithAuth(`${apiUrl}/${productId}`);
  const variantLinked = dbLinked.data.variants[0];
  console.log('=> DB Sau khi Linked (Option tự động sinh Spec 16GB):');
  console.log('  ', variantLinked.specifications.map((s: any) => ({
    def: s.specificationDefinitionId,
    opt: s.specificationOptionId,
  })));

  // Bước Unlink: Gỡ bỏ Option, không gửi specifications trong payload
  console.log('\n[BƯỚC 2] Unlink Option mapping (options = [], không gửi specifications)...');
  const updateUnlinkData = JSON.parse(JSON.stringify(updateLinkData));
  updateUnlinkData.options = [];
  updateUnlinkData.variants[0].optionValues = [];
  updateUnlinkData.variants[0].specifications = []; // Không gửi specifications

  await fetchWithAuth(`${apiUrl}/${productId}`, {
    method: 'PUT',
    body: JSON.stringify(updateUnlinkData)
  });

  const dbUnlinked = await fetchWithAuth(`${apiUrl}/${productId}`);
  const variantUnlinked = dbUnlinked.data.variants[0];

  console.log('=> DB Sau Unlink:');
  console.log(`  Variant ID hiện tại: ${variantUnlinked.id}`);
  console.log(`  Variant ID ban đầu:  ${initialVariantId}`);
  const isVariantIdPreserved = variantUnlinked.id === initialVariantId;
  console.log(`  => Variant ID được giữ nguyên: ${isVariantIdPreserved ? 'PASS' : 'FAIL'}`);

  // Test Cart resolve sau khi unlink
  const cartAfterUnlink = await resolveCart(initialVariantId);
  const resolvedItem = cartAfterUnlink.data.items[0];
  const isCartResolvable = resolvedItem?.variantId === initialVariantId && resolvedItem?.purchasable === true;
  console.log(`  => Dòng giỏ hàng tham chiếu ID cũ resolve thành công: ${isCartResolvable ? 'PASS' : 'FAIL'}`);
  console.log(`     Chi tiết resolve:`, {
    variantId: resolvedItem?.variantId,
    productName: resolvedItem?.productName,
    variantName: resolvedItem?.variantName,
    price: resolvedItem?.price,
    purchasable: resolvedItem?.purchasable,
    message: resolvedItem?.message,
  });

  const unlinkedSpecs = variantUnlinked.specifications.map((s: any) => ({
    def: s.specificationDefinitionId,
    opt: s.specificationOptionId,
    num: s.valueNumber
  }));
  console.log(`  Specs sau Unlink:`, unlinkedSpecs);

  const isLinkedSpecRetained = unlinkedSpecs.some((s: any) => s.def === defId && s.opt === opt1Id);
  const isDirectSpecDeleted = !unlinkedSpecs.some((s: any) => s.def === numDefId);

  console.log(`  => Spec SELECT (16GB) được retained giữ lại: ${isLinkedSpecRetained ? 'PASS' : 'FAIL'}`);
  console.log(`  => Spec trực tiếp (NUMBER 3200) thiếu trong payload đã được xóa đúng: ${isDirectSpecDeleted ? 'PASS' : 'FAIL'}`);

  console.log('\n====================================================');
  console.log('--- TỔNG KẾT NGHIỆM THU API BACKEND ---');
  console.log(`1. Update/unlink giữ nguyên variantId + Cart resolve: ${isVariantIdPreserved && isCartResolvable ? 'PASS' : 'FAIL'}`);
  console.log(`2. Xung đột 16GB vs 8GB báo lỗi + DB không đổi:       ${conflictRejected && conflictDbUnchanged ? 'PASS' : 'FAIL'}`);
  console.log(`3. Unlink giữ Spec SELECT và xóa đúng Spec trực tiếp: ${isLinkedSpecRetained && isDirectSpecDeleted ? 'PASS' : 'FAIL'}`);
  console.log('====================================================');

  // Dọn dẹp dữ liệu test
  await fetchWithAuth(`${apiUrl}/${productId}`, { method: 'DELETE' });
  console.log(`\n=> Đã xóa sản phẩm test ${productId}. Hoàn tất.`);
}

run().catch(console.error);
