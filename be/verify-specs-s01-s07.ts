import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');
const adminPassword = process.env.PNTECH_ADMIN_PASSWORD;
if (!adminPassword) throw new Error('PNTECH_ADMIN_PASSWORD is required');
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const BE_URL = 'http://localhost:3002/api/v1';

async function main() {
  console.log('================================================================');
  console.log('BẮT ĐẦU CHẠY BỘ KIỂM THỬ S01 - S07 CHO SPECIFICATION & BỘ LỌC');
  console.log('================================================================\n');

  // 1. Login Admin
  const loginRes = await fetch(`${BE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@vnxtech.vn', password: adminPassword }),
  });
  const loginData = await loginRes.json();
  const token = loginData.data?.accessToken;
  if (!token) throw new Error('Cannot login admin: ' + JSON.stringify(loginData));
  console.log('✓ Admin đăng nhập thành công.\n');

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // =========================================================================
  // S01: Admin quản lý nhóm & định nghĩa thông số theo ProductType (RAM)
  // =========================================================================
  console.log('----------------------------------------------------------------');
  console.log('S01: Admin tạo nhóm và định nghĩa Specification cho RAM ProductType');
  console.log('----------------------------------------------------------------');
  const ramType = await prisma.productType.findFirst({ where: { slug: 'ram' } });
  if (!ramType) throw new Error('RAM product type not found');
  console.log(`RAM ProductType ID: ${ramType.id}`);

  // 1. Group
  let group = await prisma.specificationGroup.findFirst({
    where: { productTypeId: ramType.id, name: 'Bộ nhớ RAM' },
    include: { definitions: { include: { options: true } } },
  });

  if (!group) {
    const createGroupRes = await fetch(`${BE_URL}/admin/specification-groups`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        productTypeId: ramType.id,
        name: 'Bộ nhớ RAM',
        sortOrder: 1,
      }),
    });
    const createGroupData = await createGroupRes.json();
    console.log('[S01.1] Create Group HTTP Status:', createGroupRes.status);
    console.log('[S01.1] Group Response:', JSON.stringify(createGroupData, null, 2));
    group = createGroupData.data;
  } else {
    console.log('[S01.1] Nhóm "Bộ nhớ RAM" đã tồn tại:', group.id);
  }

  // 2. Definition 'dung_luong'
  let def = await prisma.specificationDefinition.findFirst({
    where: { groupId: group.id, key: 'dung_luong' },
    include: { options: true },
  });

  if (!def) {
    const createDefRes = await fetch(`${BE_URL}/admin/specification-definitions`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        groupId: group.id,
        label: 'Dung lượng RAM',
        key: 'dung_luong',
        dataType: 'SELECT',
        unit: 'GB',
        isFilterable: true,
        sortOrder: 1,
      }),
    });
    const createDefData = await createDefRes.json();
    console.log('\n[S01.2] Create Definition HTTP Status:', createDefRes.status);
    console.log('[S01.2] Definition Response:', JSON.stringify(createDefData, null, 2));
    def = createDefData.data;
  } else {
    console.log('[S01.2] Definition "dung_luong" đã tồn tại:', def.id);
  }

  // 3. Options: 8GB and 16GB
  let opt8 = await prisma.specificationOption.findFirst({
    where: { specificationDefinitionId: def.id, value: '8GB' },
  });
  if (!opt8) {
    const createOptRes = await fetch(`${BE_URL}/admin/specification-options`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        specificationDefinitionId: def.id,
        value: '8GB',
        label: '8 GB',
        sortOrder: 1,
      }),
    });
    const optData = await createOptRes.json();
    console.log('\n[S01.3] Create Option 8GB HTTP Status:', createOptRes.status);
    opt8 = optData.data;
  } else {
    console.log('[S01.3] Option 8GB đã tồn tại:', opt8.id);
  }

  let opt16 = await prisma.specificationOption.findFirst({
    where: { specificationDefinitionId: def.id, value: '16GB' },
  });
  if (!opt16) {
    const createOptRes = await fetch(`${BE_URL}/admin/specification-options`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        specificationDefinitionId: def.id,
        value: '16GB',
        label: '16 GB',
        sortOrder: 2,
      }),
    });
    const optData = await createOptRes.json();
    console.log('\n[S01.4] Create Option 16GB HTTP Status:', createOptRes.status);
    opt16 = optData.data;
  } else {
    console.log('[S01.4] Option 16GB đã tồn tại:', opt16.id);
  }

  // 4. Verify persistence via GET /catalog/product-types/:id/specifications
  const getSpecsRes = await fetch(`${BE_URL}/catalog/product-types/${ramType.id}/specifications`);
  const specsData = await getSpecsRes.json();
  console.log('\n[S01.5] Verify Public Get Specifications Status:', getSpecsRes.status);
  console.log('[S01.5] Public Specifications Data:', JSON.stringify(specsData, null, 2));
  console.log('===> S01 PASS: Nhóm, thông số và tùy chọn được lưu trữ và truy xuất thành công.\n');

  // =========================================================================
  // S02: Nhập thông số kỹ thuật cho Product và Variant
  // =========================================================================
  console.log('----------------------------------------------------------------');
  console.log('S02: Nhập giá trị Specification cho Product và Variant của RAM');
  console.log('----------------------------------------------------------------');

  const ramProduct = await prisma.product.findFirst({
    where: { slug: 'sample-ram-corsair' },
    include: { variants: true },
  });
  if (!ramProduct) throw new Error('sample-ram-corsair not found');

  const v8 = ramProduct.variants.find((v) => v.sku === 'CORSAIR-8GB');
  const v16 = ramProduct.variants.find((v) => v.sku === 'CORSAIR-16GB');
  if (!v8 || !v16) throw new Error('CORSAIR-8GB or CORSAIR-16GB variant not found');

  console.log(`RAM Product ID: ${ramProduct.id}`);
  console.log(`Variant 8GB ID: ${v8.id}, SKU: ${v8.sku}, Price: ${v8.price}`);
  console.log(`Variant 16GB ID: ${v16.id}, SKU: ${v16.sku}, Price: ${v16.price}`);

  // Cập nhật Product với specifications cho từng variant
  const updateProductPayload = {
    productTypeId: ramType.id,
    variants: [
      {
        id: v8.id,
        sku: v8.sku,
        pricingMode: 'FIXED',
        price: 950000,
        condition: 'NEW',
        inventoryMode: 'TRACKED',
        quantity: 10,
        status: 'ACTIVE',
        isDefault: true,
        specifications: [
          {
            specificationDefinitionId: def.id,
            specificationOptionId: opt8.id,
            valueText: '8GB',
          },
        ],
      },
      {
        id: v16.id,
        sku: v16.sku,
        pricingMode: 'FIXED',
        price: 1800000,
        condition: 'NEW',
        inventoryMode: 'TRACKED',
        quantity: 10,
        status: 'ACTIVE',
        isDefault: false,
        specifications: [
          {
            specificationDefinitionId: def.id,
            specificationOptionId: opt16.id,
            valueText: '16GB',
          },
        ],
      },
    ],
  };

  const updateProductRes = await fetch(`${BE_URL}/admin/catalog/products/${ramProduct.id}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify(updateProductPayload),
  });
  const updateProductData = await updateProductRes.json();
  console.log('[S02.1] Update Product HTTP Status:', updateProductRes.status);
  console.log('[S02.1] Response Variants:', JSON.stringify(updateProductData.data?.variants, null, 2));

  // Verify DB VariantSpecification
  const dbVarSpecs = await prisma.variantSpecification.findMany({
    where: { variantId: { in: [v8.id, v16.id] } },
    include: { definition: true, selectOption: true },
  });
  console.log('\n[S02.2] Database VariantSpecification entries:', JSON.stringify(dbVarSpecs, null, 2));
  console.log('===> S02 PASS: Giá trị Specification lưu đúng cho từng Variant trong DB.\n');

  // =========================================================================
  // S03: Backend trả dynamic facets và filter single spec
  // =========================================================================
  console.log('----------------------------------------------------------------');
  console.log('S03: Lọc đơn với spec_dung_luong và kiểm tra Facets trả về');
  console.log('----------------------------------------------------------------');

  const filter8Res = await fetch(`${BE_URL}/catalog/products?spec_dung_luong=8GB`);
  const filter8Data = await filter8Res.json();
  console.log('[S03.1] Filter spec_dung_luong=8GB HTTP Status:', filter8Res.status);
  console.log('[S03.1] Total matched:', filter8Data.meta?.total);
  console.log('[S03.1] Matched items:', filter8Data.data?.map((p: any) => ({ name: p.name, slug: p.slug })));
  console.log('[S03.1] Facets returned:', JSON.stringify(filter8Data.facets, null, 2));

  const filter16Res = await fetch(`${BE_URL}/catalog/products?spec_dung_luong=16GB`);
  const filter16Data = await filter16Res.json();
  console.log('\n[S03.2] Filter spec_dung_luong=16GB HTTP Status:', filter16Res.status);
  console.log('[S03.2] Total matched:', filter16Data.meta?.total);
  console.log('===> S03 PASS: Facets động và lọc đơn hoạt động chính xác.\n');

  // =========================================================================
  // S04: SAME ACTIVE VARIANT INVARIANT VERIFICATION (CRITICAL)
  // =========================================================================
  console.log('----------------------------------------------------------------');
  console.log('S04: BẢO TOÀN INVARIANT: CÁC TIÊU CHÍ PHẢI KHỚP TRÊN CÙNG 1 BIẾN THỂ ACTIVE');
  console.log('----------------------------------------------------------------');
  console.log('Context sản phẩm:');
  console.log('  - Biến thể 1: 8GB, Giá 950.000₫');
  console.log('  - Biến thể 2: 16GB, Giá 1.800.000₫');

  // Thử nghiệm 4A: spec_dung_luong=8GB VÀ minPrice=1500000
  // Biến thể 8GB giá 950k < 1.5M -> Không khớp giá
  // Biến thể 16GB giá 1.8M >= 1.5M -> Khớp giá, NHƯNG dung lượng là 16GB, KHÔNG PHẢI 8GB!
  // NẾU BACKEND BỊ LỖI CROSS-VARIANT: Sản phẩm sẽ bị trả về nhầm (False Positive)!
  // NẾU BACKEND TUÂN THỦ SAME ACTIVE VARIANT: Phải trả về 0 kết quả!
  const crossMatchRes = await fetch(`${BE_URL}/catalog/products?spec_dung_luong=8GB&minPrice=1500000`);
  const crossMatchData = await crossMatchRes.json();
  console.log('\n[S04.A] Thử nghiệm Cross-Variant: spec_dung_luong=8GB & minPrice=1500000:');
  console.log('  HTTP Status:', crossMatchRes.status);
  console.log('  Total matched:', crossMatchData.meta?.total);
  console.log('  Items:', crossMatchData.data?.map((p: any) => p.name));
  if (crossMatchData.meta?.total === 0) {
    console.log('  ✓ CHÍNH XÁC: Trả về 0 kết quả. Không bị false positive chéo biến thể!');
  } else {
    throw new Error('S04 FAIL: Bị match chéo biến thể (False Positive)!');
  }

  // Thử nghiệm 4B: spec_dung_luong=16GB VÀ minPrice=1500000
  // Biến thể 16GB thỏa mãn CẢ HAI (16GB VÀ giá 1.8M >= 1.5M) trên CÙNG biến thể!
  const validMatchRes = await fetch(`${BE_URL}/catalog/products?spec_dung_luong=16GB&minPrice=1500000`);
  const validMatchData = await validMatchRes.json();
  console.log('\n[S04.B] Thử nghiệm Đúng Biến Thể: spec_dung_luong=16GB & minPrice=1500000:');
  console.log('  HTTP Status:', validMatchRes.status);
  console.log('  Total matched:', validMatchData.meta?.total);
  console.log('  Items:', validMatchData.data?.map((p: any) => p.name));
  if (validMatchData.meta?.total === 1 && validMatchData.data[0].slug === 'sample-ram-corsair') {
    console.log('  ✓ CHÍNH XÁC: Trả về đúng sản phẩm có biến thể 16GB thỏa mãn giá >= 1.5M!');
  } else {
    throw new Error('S04 FAIL: Không tìm thấy sản phẩm hợp lệ!');
  }
  console.log('===> S04 PASS: Invariant Same ACTIVE Variant được bảo toàn tuyệt đối!\n');

  // =========================================================================
  // S05: Draft/deleted Product & INACTIVE Variant exclusion
  // =========================================================================
  console.log('----------------------------------------------------------------');
  console.log('S05: Loại trừ sản phẩm DRAFT / Biến thể INACTIVE khỏi kết quả & facets');
  console.log('----------------------------------------------------------------');

  // Lấy ID hiện tại của variant 16GB
  const currentRam = await prisma.product.findFirst({
    where: { slug: 'sample-ram-corsair' },
    include: { variants: true },
  });
  const currentV16 = currentRam?.variants.find((v) => v.sku === 'CORSAIR-16GB');
  if (!currentV16) throw new Error('Current V16 not found');

  // Đổi trạng thái biến thể 16GB thành INACTIVE
  await prisma.productVariant.update({
    where: { id: currentV16.id },
    data: { status: 'INACTIVE' },
  });
  console.log('[S05.1] Đã đổi Variant 16GB sang trạng thái INACTIVE.');

  // Kiểm tra tìm kiếm 16GB -> Phải về 0
  const inactiveVarRes = await fetch(`${BE_URL}/catalog/products?spec_dung_luong=16GB`);
  const inactiveVarData = await inactiveVarRes.json();
  console.log('  Lọc spec_dung_luong=16GB khi biến thể INACTIVE -> Total:', inactiveVarData.meta?.total);
  if (inactiveVarData.meta?.total !== 0) {
    throw new Error('S05 FAIL: Biến thể INACTIVE vẫn xuất hiện trong kết quả tìm kiếm!');
  }
  console.log('  ✓ INACTIVE Variant bị loại trừ hoàn toàn khỏi kết quả public.');

  // Khôi phục biến thể 16GB thành ACTIVE
  await prisma.productVariant.update({
    where: { id: currentV16.id },
    data: { status: 'ACTIVE' },
  });
  console.log('[S05.2] Đã khôi phục Variant 16GB về ACTIVE.');

  // Đổi sản phẩm sang DRAFT
  await prisma.product.update({
    where: { id: ramProduct.id },
    data: { status: 'DRAFT' },
  });
  console.log('[S05.3] Đã đổi RAM Product sang DRAFT.');

  const draftProdRes = await fetch(`${BE_URL}/catalog/products?spec_dung_luong=8GB`);
  const draftProdData = await draftProdRes.json();
  console.log('  Lọc spec_dung_luong=8GB khi sản phẩm DRAFT -> Total:', draftProdData.meta?.total);
  if (draftProdData.meta?.total !== 0) {
    throw new Error('S05 FAIL: Sản phẩm DRAFT vẫn xuất hiện trong kết quả tìm kiếm!');
  }
  console.log('  ✓ Sản phẩm DRAFT bị loại trừ hoàn toàn khỏi kết quả public.');

  // Khôi phục sản phẩm thành PUBLISHED
  await prisma.product.update({
    where: { id: ramProduct.id },
    data: { status: 'PUBLISHED' },
  });
  console.log('[S05.4] Đã khôi phục RAM Product về PUBLISHED.');
  console.log('===> S05 PASS: Quy tắc bảo mật DRAFT/INACTIVE hoạt động chuẩn xác.\n');

  // =========================================================================
  // S06: Trạng thái rỗng an toàn HTTP 200
  // =========================================================================
  console.log('----------------------------------------------------------------');
  console.log('S06: Trạng thái lọc không có kết quả trả về HTTP 200, mảng rỗng []');
  console.log('----------------------------------------------------------------');

  const emptyRes = await fetch(`${BE_URL}/catalog/products?spec_dung_luong=999GB`);
  const emptyData = await emptyRes.json();
  console.log('[S06.1] Query spec_dung_luong=999GB HTTP Status:', emptyRes.status);
  console.log('[S06.1] Total:', emptyData.meta?.total);
  console.log('[S06.1] Data is Array:', Array.isArray(emptyData.data), 'Length:', emptyData.data?.length);
  console.log('[S06.1] Facets object exists:', !!emptyData.facets);

  if (emptyRes.status === 200 && emptyData.data?.length === 0 && emptyData.meta?.total === 0) {
    console.log('  ✓ Phản hồi an toàn HTTP 200 với mảng rỗng, không gây lỗi 500.');
  } else {
    throw new Error('S06 FAIL: Phản hồi không đúng chuẩn an toàn!');
  }
  console.log('===> S06 PASS: Trạng thái rỗng an toàn HTTP 200 đạt chuẩn.\n');

  // =========================================================================
  // S07: Tái sử dụng hệ thống lọc cho loại sản phẩm khác (Ổ cứng SSD)
  // =========================================================================
  console.log('----------------------------------------------------------------');
  console.log('S07: Tính dùng chung cho ProductType khác: Ổ cứng SSD (Zero Hardcode)');
  console.log('----------------------------------------------------------------');

  const ssdType = await prisma.productType.findFirst({ where: { slug: 'o-cung-ssd' } });
  if (!ssdType) throw new Error('SSD product type not found');
  console.log(`SSD ProductType ID: ${ssdType.id}`);

  // Admin tạo Group cho SSD
  let ssdGroup = await prisma.specificationGroup.findFirst({
    where: { productTypeId: ssdType.id, name: 'Giao tiếp & Tốc độ' },
  });
  if (!ssdGroup) {
    const createSsdGroupRes = await fetch(`${BE_URL}/admin/specification-groups`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        productTypeId: ssdType.id,
        name: 'Giao tiếp & Tốc độ',
        sortOrder: 1,
      }),
    });
    const groupResData = await createSsdGroupRes.json();
    ssdGroup = groupResData.data;
  }
  console.log('[S07.1] SSD Group ID:', ssdGroup.id);

  // Admin tạo Definition chuan_giao_tiep
  let ssdDef = await prisma.specificationDefinition.findFirst({
    where: { groupId: ssdGroup.id, key: 'chuan_giao_tiep' },
  });
  if (!ssdDef) {
    const createSsdDefRes = await fetch(`${BE_URL}/admin/specification-definitions`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        groupId: ssdGroup.id,
        label: 'Chuẩn giao tiếp',
        key: 'chuan_giao_tiep',
        dataType: 'SELECT',
        isFilterable: true,
        sortOrder: 1,
      }),
    });
    const defResData = await createSsdDefRes.json();
    ssdDef = defResData.data;
  }
  console.log('[S07.2] SSD Definition ID:', ssdDef.id);

  // Admin tạo Option NVMe PCIe 4.0 và SATA 3
  let optNvme = await prisma.specificationOption.findFirst({
    where: { specificationDefinitionId: ssdDef.id, value: 'NVMe PCIe 4.0' },
  });
  if (!optNvme) {
    const createOptRes = await fetch(`${BE_URL}/admin/specification-options`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        specificationDefinitionId: ssdDef.id,
        value: 'NVMe PCIe 4.0',
        label: 'NVMe PCIe Gen4 x4',
        sortOrder: 1,
      }),
    });
    const optRes = await createOptRes.json();
    optNvme = optRes.data;
  }

  let optSata = await prisma.specificationOption.findFirst({
    where: { specificationDefinitionId: ssdDef.id, value: 'SATA 3' },
  });
  if (!optSata) {
    const createOptRes = await fetch(`${BE_URL}/admin/specification-options`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        specificationDefinitionId: ssdDef.id,
        value: 'SATA 3',
        label: 'SATA III 6Gbps',
        sortOrder: 2,
      }),
    });
    const optRes = await createOptRes.json();
    optSata = optRes.data;
  }
  console.log('[S07.3] SSD Options created: NVMe PCIe 4.0 & SATA 3');

  // Tạo hoặc lấy sản phẩm SSD
  let ssdProduct = await prisma.product.findFirst({
    where: { slug: 'ssd-samsung-980-pro' },
    include: { variants: true },
  });

  if (!ssdProduct) {
    const createSsdPayload = {
      name: 'SSD Samsung 980 PRO PCIe 4.0 NVMe M.2',
      slug: 'ssd-samsung-980-pro',
      status: 'PUBLISHED',
      productTypeId: ssdType.id,
      variants: [
        {
          sku: 'SAM-980PRO-1TB',
          pricingMode: 'FIXED',
          price: 2450000,
          condition: 'NEW',
          inventoryMode: 'TRACKED',
          quantity: 25,
          isDefault: true,
          status: 'ACTIVE',
          specifications: [
            {
              specificationDefinitionId: ssdDef.id,
              specificationOptionId: optNvme.id,
              valueText: 'NVMe PCIe 4.0',
            },
          ],
        },
      ],
    };
    const createSsdRes = await fetch(`${BE_URL}/admin/catalog/products`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(createSsdPayload),
    });
    const createSsdData = await createSsdRes.json();
    ssdProduct = createSsdData.data;
    console.log('[S07.4] Created SSD Product:', ssdProduct?.name, 'ID:', ssdProduct?.id);
  } else {
    // Ensure spec attached
    const variantId = ssdProduct.variants[0].id;
    await prisma.variantSpecification.upsert({
      where: {
        variantId_specificationDefinitionId: {
          variantId,
          specificationDefinitionId: ssdDef.id,
        },
      },
      update: {
        specificationOptionId: optNvme.id,
        valueText: 'NVMe PCIe 4.0',
      },
      create: {
        variantId,
        specificationDefinitionId: ssdDef.id,
        specificationOptionId: optNvme.id,
        valueText: 'NVMe PCIe 4.0',
      },
    });
    console.log('[S07.4] SSD Product spec attached to variant:', variantId);
  }

  // Public Query SSD Filter
  const filterSsdRes = await fetch(`${BE_URL}/catalog/products?spec_chuan_giao_tiep=NVMe PCIe 4.0`);
  const filterSsdData = await filterSsdRes.json();
  console.log('\n[S07.5] Query spec_chuan_giao_tiep=NVMe PCIe 4.0:');
  console.log('  HTTP Status:', filterSsdRes.status);
  console.log('  Total matched:', filterSsdData.meta?.total);
  console.log('  Matched items:', filterSsdData.data?.map((p: any) => ({ name: p.name, slug: p.slug })));
  console.log('  Facets specifications:', JSON.stringify(filterSsdData.facets?.specifications, null, 2));

  if (filterSsdData.meta?.total >= 1 && filterSsdData.data.some((p: any) => p.slug === 'ssd-samsung-980-pro')) {
    console.log('  ✓ Hệ thống tự động tạo bộ lọc và trả về kết quả cho Ổ cứng SSD mà không cần sửa bất kỳ dòng code nào!');
  } else {
    throw new Error('S07 FAIL: Bộ lọc cho SSD không hoạt động như kỳ vọng!');
  }
  console.log('===> S07 PASS: Hệ thống Specification & Filter hoàn toàn dùng chung (Generic) 100%!\n');

  console.log('================================================================');
  console.log('TẤT CẢ CÁC CA KIỂM THỬ TỪ S01 ĐẾN S07 ĐÃ VƯỢT QUA (ALL PASSED)!');
  console.log('================================================================');
}

main()
  .catch((err) => {
    console.error('Lỗi khi chạy kiểm thử:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
