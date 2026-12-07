import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { ProductService } from '../src/modules/product/product.service';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

async function runTest() {
  console.log('Khởi tạo app...');
  const app = await NestFactory.createApplicationContext(AppModule);
  const productService = app.get<ProductService>(ProductService);
  const prisma = app.get<PrismaService>(PrismaService);

  console.log('--- SETUP DATA ---');
  const def = await prisma.specificationDefinition.findFirst({
    where: { dataType: 'SELECT' },
    include: { options: true },
  });

  if (!def || def.options.length < 2) {
    throw new Error('Not enough specification definition options');
  }

  const defId = def.id;
  const opt1 = def.options[0];
  const opt2 = def.options[1];

  const slug = 'test-e2e-product-' + Date.now();
  console.log(`Tạo Product ID với slug: ${slug}`);

  const productData = {
    name: 'Test E2E Product',
    slug,
    status: 'PUBLISHED' as any,
    inventoryMode: 'TRACKED' as any,
    pricingMode: 'FIXED' as any,
    price: 1000,
    categories: [],
    images: [],
    options: [],
    variants: [
      {
        sku: 'TEST-E2E-01',
        pricingMode: 'FIXED' as any,
        price: 1000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED' as any,
        isDefault: true,
        optionValues: [],
        specifications: [
          {
            specificationDefinitionId: defId,
            specificationOptionId: opt1.id,
            valueText: opt1.value,
          },
        ],
      },
    ],
  };

  const created = await productService.create(productData as any);
  const productId = created.id;

  const dbInitial = await prisma.productVariant.findFirst({
    where: { productId },
    include: { specifications: true },
  });
  console.log('DB Ban đầu:');
  console.log(`Variant ID: ${dbInitial?.id}`);
  console.log(`Specifications:`, dbInitial?.specifications.map(s => s.specificationOptionId));
  
  const initialVariantId = dbInitial?.id;

  console.log('\n--- TEST XUNG ĐỘT ---');
  const updateConflictData = {
    ...productData,
    options: [
      {
        name: def.label,
        specificationDefinitionId: defId,
        sortOrder: 0,
        values: [
          {
            value: opt2.value,
            specificationOptionId: opt2.id,
            sortOrder: 0,
          },
        ],
      },
    ],
    variants: [
      {
        id: initialVariantId,
        sku: 'TEST-E2E-01',
        pricingMode: 'FIXED' as any,
        price: 1000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED' as any,
        isDefault: true,
        optionValues: [
          { optionName: def.label, value: opt2.value },
        ],
        specifications: undefined, // Không gửi specifications
      },
    ],
  };

  try {
    await productService.update(productId, updateConflictData as any);
    console.log('=> LỖI: Request không bị reject!');
  } catch (e: any) {
    console.log('=> XUNG ĐỘT REQUEST REJECT THÀNH CÔNG:', e.response?.message || e.message);
  }

  const dbAfterConflict = await prisma.productVariant.findFirst({
    where: { productId },
    include: { specifications: true },
  });
  console.log('DB Sau Conflict (Mong đợi: Không đổi):');
  console.log(`Specifications:`, dbAfterConflict?.specifications.map(s => s.specificationOptionId));

  console.log('\n--- TEST UNLINK ---');
  const updateLinkData: any = { ...updateConflictData };
  updateLinkData.variants[0].specifications = [];
  await productService.update(productId, updateLinkData as any);

  const dbLinked = await prisma.productVariant.findFirst({
    where: { productId },
    include: { specifications: true },
  });
  console.log('DB Sau Linked (Option tự sinh Spec):');
  console.log(`Specifications:`, dbLinked?.specifications.map(s => s.specificationOptionId));
  
  const updateUnlinkData = {
    ...updateLinkData,
    options: [],
    variants: [
      {
        id: initialVariantId,
        sku: 'TEST-E2E-01',
        pricingMode: 'FIXED' as any,
        price: 1000,
        status: 'ACTIVE',
        inventoryMode: 'TRACKED' as any,
        isDefault: true,
        optionValues: [],
        specifications: undefined
      }
    ]
  };
  await productService.update(productId, updateUnlinkData as any);

  const dbUnlinked = await prisma.productVariant.findFirst({
    where: { productId },
    include: { specifications: true },
  });
  console.log('DB Sau Unlink (Mong đợi: Variant ID giữ nguyên, Spec được giữ lại):');
  console.log(`Variant ID: ${dbUnlinked?.id} (Giữ nguyên: ${dbUnlinked?.id === initialVariantId})`);
  console.log(`Specifications:`, dbUnlinked?.specifications.map(s => s.specificationOptionId));

  // Cleanup
  await prisma.variantSpecification.deleteMany({ where: { variant: { productId } } });
  await prisma.variantOptionValue.deleteMany({ where: { variant: { productId } } });
  await prisma.inventory.deleteMany({ where: { variant: { productId } } });
  await prisma.productVariant.deleteMany({ where: { productId } });
  await prisma.productOption.deleteMany({ where: { productId } });
  await prisma.product.delete({ where: { id: productId } });

  await app.close();
  console.log('Xong!');
}

runTest().catch(e => {
  console.error(e);
  process.exit(1);
});
