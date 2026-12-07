import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { PrismaService } from './src/infrastructure/database/prisma.service';
import { ProductService } from './src/modules/product/product.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const prisma = app.get(PrismaService);
  const productService = app.get(ProductService);

  console.log('--- BẮT ĐẦU TEST ---');

  // 1. Tạo một sản phẩm mới để test
  const productDto = {
    name: 'Test Product Conflict',
    slug: 'test-product-conflict-' + Date.now(),
    status: 'PUBLISHED' as any,
    inventoryMode: 'TRACKED' as any,
    pricingMode: 'FIXED' as any,
    price: 1000,
    categories: [],
    images: [],
    variants: [
      {
        sku: 'TEST-01',
        pricingMode: 'FIXED' as any,
        price: 1000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED' as any,
        isDefault: true,
        optionValues: [],
        specifications: [
          // Giả sử có một SpecificationDefinitionId (Dung lượng) trong DB
          // Tạm thời lấy cái đầu tiên là SELECT
        ]
      }
    ],
    options: []
  };

  const def = await prisma.specificationDefinition.findFirst({
    where: { dataType: 'SELECT' },
    include: { options: true }
  });

  if (!def || def.options.length < 2) {
    console.error('Không tìm thấy SpecificationDefinition kiểu SELECT có ít nhất 2 options để test.');
    process.exit(1);
  }

  const defId = def.id;
  const opt1 = def.options[0];
  const opt2 = def.options[1];

  console.log(`\nSử dụng Definition [${def.label}] (ID: ${defId})`);

  // Thêm thông số nhập thủ công vào sản phẩm
  (productDto.variants[0].specifications as any[]).push({
    specificationDefinitionId: defId,
    specificationOptionId: opt1.id,
    valueText: opt1.value
  });

  console.log('\n[1] Tạo sản phẩm với Spec nhập trực tiếp...');
  const created = await productService.create(productDto as any);
  console.log(`=> Đã tạo Product ID: ${created.id}`);

  const v1 = await prisma.productVariant.findFirst({
    where: { productId: created.id },
    include: { specifications: true }
  });
  console.log('DB Variant Specs ban đầu:', JSON.stringify(v1?.specifications.map(s => ({ def: s.specificationDefinitionId, opt: s.specificationOptionId })), null, 2));

  // 2. Test Xung Đột
  console.log('\n[2] Kiểm tra xung đột: Update Option để map vào Definition vừa rồi, nhưng vẫn gửi Spec nhập trực tiếp');
  const updateDtoConflict = {
    options: [
      {
        name: 'Dung lượng',
        specificationDefinitionId: defId,
        sortOrder: 0,
        values: [
          {
            value: opt2.value, // Chọn option khác
            specificationOptionId: opt2.id,
            sortOrder: 0
          }
        ]
      }
    ],
    variants: [
      {
        id: v1!.id,
        sku: 'TEST-01',
        pricingMode: 'FIXED' as any,
        price: 1000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED' as any,
        isDefault: true,
        optionValues: [
          {
            optionName: 'Dung lượng',
            value: opt2.value
          }
        ],
        specifications: [
          {
            specificationDefinitionId: defId,
            specificationOptionId: opt1.id,
            valueText: opt1.value
          }
        ]
      }
    ]
  };

  try {
    console.log('Request Payload:', JSON.stringify(updateDtoConflict, null, 2));
    await productService.update(created.id, updateDtoConflict as any);
    console.log('=> LỖI: Request không bị reject!');
  } catch (err: any) {
    console.log('=> Request BỊ REJECT thành công!');
    console.log('Response Error:', err.response || err.message);
  }

  const v1_after_conflict = await prisma.productVariant.findFirst({
    where: { productId: created.id },
    include: { specifications: true }
  });
  console.log('DB Variant Specs sau khi reject:', JSON.stringify(v1_after_conflict?.specifications.map(s => ({ def: s.specificationDefinitionId, opt: s.specificationOptionId })), null, 2));

  // 3. Test Unlink giữ lại Spec
  console.log('\n[3] Test Unlink giữ Spec hiện tại');
  // Trước tiên, update thành công để tạo spec liên kết (Bỏ manual spec ra khỏi payload)
  const updateDtoLink = {
    options: updateDtoConflict.options,
    variants: [
      {
        ...updateDtoConflict.variants[0],
        specifications: [] // Bỏ spec thủ công
      }
    ]
  };
  await productService.update(created.id, updateDtoLink as any);
  console.log('=> Đã liên kết Option thành công.');
  
  const v1_linked = await prisma.productVariant.findFirst({
    where: { productId: created.id },
    include: { specifications: true }
  });
  console.log('DB Variant Specs sau khi liên kết (Auto):', JSON.stringify(v1_linked?.specifications.map(s => ({ def: s.specificationDefinitionId, opt: s.specificationOptionId })), null, 2));

  // Bây giờ thực hiện Unlink bằng cách bỏ options đi, và cố tình KHÔNG gửi specifications lên
  console.log('\nThực hiện Unlink (không gửi specification nào trong payload)');
  const updateDtoUnlink = {
    options: [], // Xóa option
    variants: [
      {
        id: v1!.id,
        sku: 'TEST-01',
        pricingMode: 'FIXED' as any,
        price: 1000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED' as any,
        isDefault: true,
        optionValues: [],
        specifications: undefined // Cố tình KHÔNG GỬI
      }
    ]
  };

  await productService.update(created.id, updateDtoUnlink as any);
  console.log('=> Đã unlink Option thành công.');

  const v1_unlinked = await prisma.productVariant.findFirst({
    where: { productId: created.id },
    include: { specifications: true }
  });
  console.log('DB Variant Specs sau khi Unlink (Mong đợi: Vẫn giữ lại Spec cũ):', JSON.stringify(v1_unlinked?.specifications.map(s => ({ def: s.specificationDefinitionId, opt: s.specificationOptionId })), null, 2));


  // Clean up
  await prisma.productVariant.deleteMany({ where: { productId: created.id } });
  await prisma.productOption.deleteMany({ where: { productId: created.id } });
  await prisma.product.delete({ where: { id: created.id } });

  console.log('\n--- KẾT THÚC TEST ---');
  await app.close();
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
