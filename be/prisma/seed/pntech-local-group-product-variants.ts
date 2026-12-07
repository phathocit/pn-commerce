import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';

const families = [
  {
    parentSourceSlug: 'kingston-nv3-1tb-snv3s-1000g',
    sourceSlugs: ['kingston-nv3-500gb-snv3s-500g', 'kingston-nv3-1tb-snv3s-1000g', 'kingston-nv3-2tb-snv3s-2000g'],
    slug: 'kingston-nv3',
    name: 'Kingston NV3 SSD PCIe 4.0 NVMe M.2',
    summary: 'Ổ cứng Kingston NV3 M.2 2280 PCIe 4.0 x4 NVMe, chọn dung lượng 500GB, 1TB hoặc 2TB.',
    seoTitle: 'SSD Kingston NV3 PCIe 4.0 NVMe M.2 | PNTECH',
    seoDescription: 'Ổ cứng SSD Kingston NV3 M.2 PCIe 4.0 NVMe, có các phiên bản 500GB, 1TB và 2TB. Giá, SKU và thông số theo từng phiên bản.',
    optionName: 'Dung lượng',
    specificationKey: 'capacity_gb',
    variants: [
      { sourceSlug: 'kingston-nv3-500gb-snv3s-500g', label: '500 GB', number: 500 },
      { sourceSlug: 'kingston-nv3-1tb-snv3s-1000g', label: '1 TB', number: 1000 },
      { sourceSlug: 'kingston-nv3-2tb-snv3s-2000g', label: '2 TB', number: 2000 },
    ],
  },
  {
    parentSourceSlug: 'samsung-990-pro-1tb-mz-v9p1t0bw',
    sourceSlugs: ['samsung-990-pro-1tb-mz-v9p1t0bw', 'samsung-990-pro-2tb-mz-v9p2t0bw', 'samsung-990-pro-4tb-mz-v9p4t0bw'],
    slug: 'samsung-990-pro',
    name: 'Samsung 990 PRO SSD PCIe 4.0 NVMe M.2',
    summary: 'Ổ cứng Samsung 990 PRO M.2 PCIe 4.0 NVMe, chọn dung lượng 1TB, 2TB hoặc 4TB.',
    seoTitle: 'SSD Samsung 990 PRO PCIe 4.0 NVMe M.2 | PNTECH',
    seoDescription: 'Ổ cứng Samsung 990 PRO PCIe 4.0 NVMe M.2 có các phiên bản 1TB, 2TB và 4TB. Giá, SKU và thông số theo từng phiên bản.',
    optionName: 'Dung lượng',
    specificationKey: 'capacity_gb',
    variants: [
      { sourceSlug: 'samsung-990-pro-1tb-mz-v9p1t0bw', label: '1 TB', number: 1000 },
      { sourceSlug: 'samsung-990-pro-2tb-mz-v9p2t0bw', label: '2 TB', number: 2000 },
      { sourceSlug: 'samsung-990-pro-4tb-mz-v9p4t0bw', label: '4 TB', number: 4000 },
    ],
  },
  {
    parentSourceSlug: 'kingston-fury-beast-32gb-ddr5-5200-kf552c40bbk2-32',
    sourceSlugs: ['kingston-fury-beast-32gb-ddr5-5200-kf552c40bbk2-32', 'kingston-fury-beast-32gb-ddr5-5600-kf556c40bbk2-32'],
    slug: 'kingston-fury-beast-32gb-ddr5',
    name: 'Kingston FURY Beast DDR5 32GB (2x16GB)',
    summary: 'Bộ RAM Kingston FURY Beast DDR5 32GB gồm 2 thanh 16GB DIMM, chọn tốc độ 5200 MT/s hoặc 5600 MT/s.',
    seoTitle: 'RAM Kingston FURY Beast DDR5 32GB | PNTECH',
    seoDescription: 'Bộ RAM Kingston FURY Beast DDR5 32GB (2x16GB), có phiên bản 5200 MT/s và 5600 MT/s. Giá và SKU hiển thị theo cấu hình.',
    optionName: 'Tốc độ RAM',
    specificationKey: 'speed_mt_s',
    variants: [
      { sourceSlug: 'kingston-fury-beast-32gb-ddr5-5200-kf552c40bbk2-32', label: '5200 MT/s', number: 5200 },
      { sourceSlug: 'kingston-fury-beast-32gb-ddr5-5600-kf556c40bbk2-32', label: '5600 MT/s', number: 5600 },
    ],
  },
] as const;

type SpecData = {
  productId: string;
  specificationDefinitionId: string;
  valueText: string | null;
  valueNumber: unknown;
  valueBoolean: boolean | null;
  specificationOptionId: string | null;
  optionValues: { specificationOptionId: string }[];
};

function specSignature(spec: SpecData): string {
  return JSON.stringify({
    text: spec.valueText,
    number: spec.valueNumber == null ? null : String(spec.valueNumber),
    boolean: spec.valueBoolean,
    select: spec.specificationOptionId,
    options: spec.optionValues.map((value) => value.specificationOptionId).sort(),
  });
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const target = new URL(databaseUrl);
  if (target.pathname !== '/pntech' || !['127.0.0.1', 'localhost'].includes(target.hostname)) {
    throw new Error('Refusing to modify a non-local or non-pntech database');
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const dryRun = process.argv.includes('--dry-run');
  try {
    const database = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (database[0]?.name !== 'pntech') throw new Error('Refusing: connected database is not pntech');

    const allSourceSlugs = families.flatMap((family) => family.sourceSlugs);
    const allSourceIds = new Set<string>();
    const familyRows = new Map<string, any[]>();
    const optionDefinitions = new Map<string, { id: string; label: string; dataType: string }>();

    for (const family of families) {
      const products = await prisma.product.findMany({
        where: { slug: { in: [...family.sourceSlugs] } },
        include: {
          categories: { select: { categoryId: true } },
          images: { orderBy: { sortOrder: 'asc' } },
          options: true,
          specifications: { include: { optionValues: { select: { specificationOptionId: true } } } },
          variants: {
            where: { deletedAt: null },
            include: {
              inventories: { select: { quantity: true, reservedQuantity: true } },
              orderItems: { select: { id: true } },
              optionValues: { select: { valueId: true } },
              specifications: { select: { id: true } },
            },
          },
        },
      });
      const bySlug = new Map(products.map((product) => [product.slug, product]));
      if (products.length !== family.sourceSlugs.length) throw new Error(`Missing source product in ${family.slug}`);
      const ordered = family.sourceSlugs.map((slug) => bySlug.get(slug)!);
      const parent = bySlug.get(family.parentSourceSlug)!;
      if (parent.deletedAt || parent.status !== 'PUBLISHED') throw new Error(`Canonical source is not published: ${family.parentSourceSlug}`);
      if (!parent.productTypeId) throw new Error(`Canonical source has no product type: ${family.parentSourceSlug}`);
      const categorySignature = (product: any) => product.categories.map((category: any) => category.categoryId).sort().join('|');

      for (const product of ordered) {
        allSourceIds.add(product.id);
        if (product.deletedAt || product.status !== 'PUBLISHED') throw new Error(`Source product is not currently published: ${product.slug}`);
        if (product.productTypeId !== parent.productTypeId || product.brandId !== parent.brandId || categorySignature(product) !== categorySignature(parent)) {
          throw new Error(`Products in ${family.slug} do not share product type, brand, and categories`);
        }
        if (product.variants.length !== 1) throw new Error(`Expected one active variant on ${product.slug}`);
        if (product.options.length > 0 || product.variants[0].optionValues.length > 0) throw new Error(`Existing options found on ${product.slug}`);
        if (product.variants[0].orderItems.length > 0) throw new Error(`Order history exists on ${product.slug}; refusing to move its variant`);
        if (product.variants[0].specifications.length > 0) throw new Error(`Existing variant specifications found on ${product.slug}; refusing to overwrite them`);
        if (product.variants[0].inventories.some((row: any) => Number(row.quantity) !== 0 || Number(row.reservedQuantity) !== 0)) {
          throw new Error(`Non-zero inventory exists on ${product.slug}`);
        }
      }

      const targetSlug = await prisma.product.findUnique({ where: { slug: family.slug }, select: { id: true } });
      if (targetSlug && !ordered.some((product) => product.id === targetSlug.id)) throw new Error(`Target slug already exists: ${family.slug}`);
      const route = await prisma.seoRoute.findUnique({ where: { path: `/${family.slug}/` } });
      if (route && !ordered.some((product) => product.id === route.targetId)) throw new Error(`Target SEO route already exists: ${family.slug}`);

      const definition = await prisma.specificationDefinition.findFirst({
        where: { key: family.specificationKey, group: { productTypeId: parent.productTypeId } },
        select: { id: true, key: true, label: true, dataType: true },
      });
      if (!definition || definition.dataType !== 'NUMBER') throw new Error(`Numeric specification ${family.specificationKey} not found for ${family.slug}`);
      optionDefinitions.set(family.slug, definition);
      familyRows.set(family.slug, ordered);
    }

    const ids = [...allSourceIds];
    const [reviews, wishlists, recentlyViewed, introPosts, directMainPost] = await Promise.all([
      prisma.productReview.count({ where: { productId: { in: ids } } }),
      prisma.wishlist.count({ where: { productId: { in: ids } } }),
      prisma.customerRecentlyViewedProduct.count({ where: { productId: { in: ids } } }),
      prisma.productIntroPost.count({ where: { productId: { in: ids } } }),
      prisma.product.count({ where: { id: { in: ids }, mainPostId: { not: null } } }),
    ]);
    if (reviews || wishlists || recentlyViewed || introPosts || directMainPost) {
      throw new Error(`Customer/editorial references exist (reviews ${reviews}, wishlists ${wishlists}, recent views ${recentlyViewed}, intro posts ${introPosts}, main posts ${directMainPost})`);
    }

    for (const family of families) {
      const rows = familyRows.get(family.slug)!;
      const definition = optionDefinitions.get(family.slug)!;
      const variants = family.variants.map((item) => {
        const product = rows.find((row) => row.slug === item.sourceSlug)!;
        const variant = product.variants[0];
        return { product, variant, label: item.label, number: item.number };
      });
      console.log(`${family.slug}: ${variants.length} variants; option ${family.optionName}; ${variants.map((item) => `${item.label}=${item.variant.sku} @ ${item.variant.price}`).join(', ')}`);
      if (dryRun) continue;

      await prisma.$transaction(async (tx) => {
        const parent = rows.find((product) => product.slug === family.parentSourceSlug)!;
        const parentVariant = parent.variants[0];
        const option = await tx.productOption.create({
          data: { productId: parent.id, name: family.optionName, sortOrder: 0, specificationDefinitionId: definition.id },
        });
        const valueByVariant = new Map<string, { id: string; number: number }>();
        for (const [index, item] of variants.entries()) {
          const value = await tx.productOptionValue.create({
            data: {
              optionId: option.id,
              value: item.label,
              sortOrder: index,
              specificationValueNumber: item.number,
            },
          });
          valueByVariant.set(item.variant.id, { id: value.id, number: item.number });
          await tx.variantOptionValue.create({ data: { variantId: item.variant.id, valueId: value.id } });
          await tx.productVariant.update({
            where: { id: item.variant.id },
            data: { productId: parent.id, isDefault: item.variant.id === parentVariant.id },
          });
          await tx.variantSpecification.create({
            data: {
              variantId: item.variant.id,
              specificationDefinitionId: definition.id,
              valueNumber: item.number,
            },
          });
        }

        const specsByDefinition = new Map<string, SpecData[]>();
        for (const product of rows) {
          for (const spec of product.specifications as SpecData[]) {
            const list = specsByDefinition.get(spec.specificationDefinitionId) ?? [];
            list.push(spec);
            specsByDefinition.set(spec.specificationDefinitionId, list);
          }
        }
        for (const [definitionId, specs] of specsByDefinition) {
          if (definitionId === definition.id) {
            for (const item of variants) {
              const mappedValue = valueByVariant.get(item.variant.id)!;
              await tx.variantSpecification.upsert({
                where: { variantId_specificationDefinitionId: { variantId: item.variant.id, specificationDefinitionId: definition.id } },
                update: { valueNumber: mappedValue.number, valueText: null, valueBoolean: null, specificationOptionId: null },
                create: { variantId: item.variant.id, specificationDefinitionId: definition.id, valueNumber: mappedValue.number },
              });
            }
            await tx.productSpecification.deleteMany({ where: { productId: { in: rows.map((row) => row.id) }, specificationDefinitionId: definition.id } });
            continue;
          }
          const uniqueValues = new Set(specs.map(specSignature));
          if (uniqueValues.size === 1) continue;
          for (const spec of specs) {
            const product = rows.find((row) => row.id === spec.productId)!;
            const variant = product.variants[0];
            await tx.variantSpecification.upsert({
              where: { variantId_specificationDefinitionId: { variantId: variant.id, specificationDefinitionId: definitionId } },
              update: {
                valueText: spec.valueText,
                valueNumber: spec.valueNumber == null ? null : String(spec.valueNumber),
                valueBoolean: spec.valueBoolean,
                specificationOptionId: spec.specificationOptionId,
                optionValues: { deleteMany: {}, create: spec.optionValues.map((value) => ({ specificationOptionId: value.specificationOptionId })) },
              },
              create: {
                variantId: variant.id,
                specificationDefinitionId: definitionId,
                valueText: spec.valueText,
                valueNumber: spec.valueNumber as any,
                valueBoolean: spec.valueBoolean,
                specificationOptionId: spec.specificationOptionId,
                optionValues: { create: spec.optionValues.map((value) => ({ specificationOptionId: value.specificationOptionId })) },
              },
            });
          }
          await tx.productSpecification.deleteMany({ where: { productId: parent.id, specificationDefinitionId: definitionId } });
        }

        let nextImageOrder = parent.images.length;
        for (const product of rows) {
          if (product.id === parent.id) continue;
          const hero = product.images[0];
          if (hero) {
            await tx.productImage.update({ where: { id: hero.id }, data: { productId: parent.id, sortOrder: nextImageOrder++ } });
          }
        }

        const sourceNotes = rows.map((product) => {
          const urls = [...(product.description ?? '').matchAll(/https?:\/\/[^\s)]+/g)].map((match) => match[0]);
          const variant = product.variants[0];
          return `- ${variant.sku}: ${product.name}; giá phiên bản được lưu trong SKU. Nguồn giá: ${urls[0] ?? 'không có'}; nguồn hãng: ${urls[1] ?? 'không có'}`;
        }).join('\n');
        await tx.product.update({
          where: { id: parent.id },
          data: {
            name: family.name,
            slug: family.slug,
            shortDescription: family.summary,
            description: `${family.summary}\n\nMỗi phiên bản có SKU, giá và thông số riêng. VAT 10% được cộng tại checkout.\n\nNguồn theo cấu hình:\n${sourceNotes}`,
            seoTitle: family.seoTitle,
            seoDescription: family.seoDescription,
          },
        });
        const hiddenAt = new Date();
        for (const product of rows) {
          if (product.id === parent.id) continue;
          await tx.product.update({ where: { id: product.id }, data: { status: 'DRAFT', deletedAt: hiddenAt } });
          await tx.seoRoute.upsert({
            where: { path: `/${product.slug}/` },
            update: { kind: 'REDIRECT', targetType: 'PRODUCT', targetId: parent.id, targetPath: `/${family.slug}/` },
            create: { path: `/${product.slug}/`, kind: 'REDIRECT', targetType: 'PRODUCT', targetId: parent.id, targetPath: `/${family.slug}/` },
          });
        }
        await tx.seoRoute.upsert({
          where: { path: `/${family.slug}/` },
          update: { kind: 'CANONICAL', targetType: 'PRODUCT', targetId: parent.id, targetPath: null },
          create: { path: `/${family.slug}/`, kind: 'CANONICAL', targetType: 'PRODUCT', targetId: parent.id },
        });
      }, { timeout: 30000 });
    }

    if (!dryRun) {
      const idToCanonical = new Map<string, string>();
      for (const family of families) {
        const rows = familyRows.get(family.slug)!;
        const parent = rows.find((product) => product.slug === family.parentSourceSlug)!;
        for (const row of rows) idToCanonical.set(row.id, parent.id);
      }
      await prisma.$transaction(async (tx) => {
        const ids = [...idToCanonical.keys()];
        const relations = await tx.productRelatedProduct.findMany({
          where: { OR: [{ productId: { in: ids } }, { relatedProductId: { in: ids } }] },
        });
        await tx.productRelatedProduct.deleteMany({
          where: { OR: [{ productId: { in: ids } }, { relatedProductId: { in: ids } }] },
        });
        const normalized = new Map<string, { productId: string; relatedProductId: string; sortOrder: number }>();
        for (const relation of relations) {
          const productId = idToCanonical.get(relation.productId) ?? relation.productId;
          const relatedProductId = idToCanonical.get(relation.relatedProductId) ?? relation.relatedProductId;
          if (productId === relatedProductId) continue;
          const key = `${productId}:${relatedProductId}`;
          if (!normalized.has(key)) normalized.set(key, { productId, relatedProductId, sortOrder: relation.sortOrder });
        }
        for (const relation of normalized.values()) {
          await tx.productRelatedProduct.create({ data: relation });
        }
      }, { timeout: 30000 });
    }
    console.log(JSON.stringify({ mode: dryRun ? 'dry-run' : 'grouped', families: families.length, hiddenSourcePages: allSourceSlugs.length - families.length }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

void main();
