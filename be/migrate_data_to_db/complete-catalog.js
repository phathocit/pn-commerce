/*
 * Complete the imported catalog taxonomy and publish the specifically selected
 * 70 products. Run in the BE container with --apply after placing the two
 * source JSON files in /tmp. The default mode is read-only.
 */
const fs = require('node:fs');
const { PrismaPg } = require('/app/node_modules/@prisma/adapter-pg');
const { PrismaClient } = require('/app/dist/generated/prisma/client');

const mapping = JSON.parse(fs.readFileSync('/tmp/catalog-mapping.json', 'utf8'));
const taxonomy = JSON.parse(fs.readFileSync('/tmp/catalog-taxonomy.json', 'utf8'));
const apply = process.argv.includes('--apply');
const selectedStt = new Set([
  ...Array.from({ length: 18 }, (_, i) => i + 5), // STT 5–22
  24,
  ...Array.from({ length: 45 }, (_, i) => i + 28), // STT 28–72
  ...Array.from({ length: 6 }, (_, i) => i + 73), // STT 73–78
]);
const brandOverrides = new Map([
  ...Array.from({ length: 15 }, (_, i) => [i + 43, 'Deepcool']),
  [382, 'HP'],
  [410, 'Microsoft'],
]);
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

function slugify(value) {
  return value.toLowerCase().replace(/đ/g, 'd').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function estimatedPrice(record) {
  const n = record.name.toLowerCase();
  const type = record.productTypeProposal;
  if (type === 'Mainboard') {
    if (/z790|z690/.test(n)) return 5_500_000;
    if (/b760/.test(n)) return /ax|wifi/.test(n) ? 3_600_000 : 2_650_000;
    if (/h610/.test(n)) return 1_820_000;
    if (/h510/.test(n)) return 1_700_000;
    if (/h410/.test(n)) return 1_600_000;
    if (/h310/.test(n)) return 1_550_000;
    return 2_200_000;
  }
  if (type === 'VGA') {
    if (/4060/.test(n)) return /aero|gaming oc/.test(n) ? 9_100_000 : 8_350_000;
    if (/3060/.test(n)) return /12g|12gb/.test(n) ? 6_800_000 : 6_200_000;
    if (/3050/.test(n)) return 5_300_000;
    if (/1650/.test(n)) return 3_400_000;
    if (/1030/.test(n)) return 1_500_000;
    return 5_000_000;
  }
  if (type === 'Màn hình') {
    const modelSize = /g34wqc/.test(n) ? 34 : /m32qc/.test(n) ? 32 :
      /(?:g27f|gs27f|m27q|g27q)/.test(n) ? 27 : /g24f/.test(n) ? 24 : 0;
    const size = Number((n.match(/(\d{2})(?:\.\d)?\s*(?:inch|”|″)/) || [])[1] || modelSize || 24);
    const qhd = /qhd|wqhd|2k|2560/.test(n);
    const hz = Number((n.match(/(\d{2,3})\s*hz/) || [])[1] ||
      (/g24f/.test(n) ? 165 : /(?:g27f|gs27f)/.test(n) ? 170 : 60));
    if (size >= 34) return qhd ? 7_200_000 : 6_500_000;
    if (size >= 31) return qhd ? 6_800_000 : 4_550_000;
    if (size >= 27 && qhd) return hz >= 200 ? 6_200_000 : 5_200_000;
    if (size >= 27) return hz >= 165 ? 3_250_000 : 2_750_000;
    return hz >= 144 ? 2_250_000 : 1_900_000;
  }
  if (type === 'Nguồn máy tính') {
    const watts = Number((n.match(/(\d{3,4})\s*w/) || [])[1] || 550);
    return Math.round((850_000 + watts * 900) / 50_000) * 50_000;
  }
  if (type === 'Case') {
    if (/aorus|digital/.test(n)) return 2_400_000;
    if (/ch560|cc560/.test(n)) return 1_650_000;
    if (/ch360|ch510/.test(n)) return 1_450_000;
    if (/m-atx|micro atx|matrexx 30/.test(n)) return 1_050_000;
    return 1_250_000;
  }
  if (type === 'Tản nhiệt CPU') {
    if (/assassin iv/.test(n)) return 3_200_000;
    if (/ak620|ag620/.test(n)) return /digital/.test(n) ? 1_850_000 : 1_500_000;
    if (/ak400/.test(n)) return /digital/.test(n) ? 1_050_000 : 675_000;
    return 350_000;
  }
  if (type === 'RAM') {
    const gb = Number((n.match(/(8|16|24|32|48|64|96)\s*gb/) || [])[1] || 8);
    let price = ({ 8: 350_000, 16: 550_000, 24: 750_000, 32: 1_050_000,
      48: 1_550_000, 64: 2_100_000, 96: 3_100_000 })[gb];
    if (/ddr5/.test(n)) price = Math.round(price * 1.35);
    if (/7600|8000|8200/.test(n)) price = Math.round(price * 1.35);
    if (/rgb/.test(n)) price = Math.round(price * 1.12);
    return Math.ceil(price / 10_000) * 10_000;
  }
  return 1_000_000;
}

async function main() {
  if (!Array.isArray(mapping.records) || mapping.records.length !== 466) {
    throw new Error('Catalog mapping must contain exactly 466 source rows');
  }
  const records = mapping.records.filter((r) => !r.importBlocked);
  if (records.length !== 464 || selectedStt.size !== 70 || [...selectedStt].some((stt) => !records.some((r) => r.stt === stt))) {
    throw new Error('Expected 464 importable products and exactly 70 selected products');
  }
  const pricePlan = records.filter((r) => selectedStt.has(r.stt)).map((r) => ({
    stt: r.stt, name: r.name, price: estimatedPrice(r),
    priceBasis: 'Estimate by model/category; availability is order-on-request',
  }));
  const summary = {
    mode: apply ? 'apply' : 'dry-run', sourceRows: mapping.records.length,
    products: records.length, plannedPublished: pricePlan.length,
    productTypes: Object.keys(taxonomy.productTypes).length,
    categories: taxonomy.categories.length,
    brands: new Set([...taxonomy.brands, ...brandOverrides.values()]).size,
    priceRangeVnd: [Math.min(...pricePlan.map((p) => p.price)), Math.max(...pricePlan.map((p) => p.price))],
  };
  if (!apply) {
    console.log(JSON.stringify({ ...summary, prices: pricePlan }, null, 2));
    return;
  }

  const result = await prisma.$transaction(async (tx) => {
    const typeByName = new Map();
    for (const name of Object.keys(taxonomy.productTypes)) {
      const slug = slugify(name);
      const row = await tx.productType.upsert({
        where: { slug },
        create: { name, slug },
        update: { name },
        select: { id: true },
      });
      typeByName.set(name, row.id);
    }

    const brandByName = new Map();
    const brandNames = new Set([...taxonomy.brands, ...brandOverrides.values()]);
    for (const name of brandNames) {
      const slug = slugify(name);
      const row = await tx.brand.upsert({
        where: { slug },
        create: { name, slug, status: 'ACTIVE' },
        update: { name, status: 'ACTIVE', deletedAt: null },
        select: { id: true },
      });
      brandByName.set(name.toLowerCase(), row.id);
    }

    const categoryByPath = new Map();
    const categoryPaths = new Set();
    for (const path of taxonomy.categories) {
      const parts = path.split(' / ');
      for (let i = 1; i <= parts.length; i++) categoryPaths.add(parts.slice(0, i).join(' / '));
    }
    for (const path of [...categoryPaths].sort((a, b) => a.split(' / ').length - b.split(' / ').length || a.localeCompare(b))) {
      const parts = path.split(' / ');
      const name = parts.at(-1);
      const parentPath = parts.length > 1 ? parts.slice(0, -1).join(' / ') : null;
      const slug = slugify(name);
      const parentId = parentPath ? categoryByPath.get(parentPath) : null;
      let row = await tx.category.findUnique({ where: { slug }, select: { id: true, parentId: true, name: true } });
      if (row && (row.name !== name || row.parentId !== parentId)) {
        throw new Error(`Category slug conflict: ${path} (${slug})`);
      }
      if (!row) row = await tx.category.create({ data: { name, slug, parentId, status: 'ACTIVE' }, select: { id: true, parentId: true, name: true } });
      categoryByPath.set(path, row.id);
    }

    const existingProducts = await tx.product.findMany({ where: { slug: { in: records.map((r) => r.slug) } }, select: { id: true, slug: true, name: true } });
    const productBySlug = new Map(existingProducts.map((p) => [p.slug, p]));
    const selectedByStt = new Map(pricePlan.map((p) => [p.stt, p]));
    let createdProducts = 0;
    let assignedProducts = 0;
    let publishedProducts = 0;

    for (const record of records) {
      let product = productBySlug.get(record.slug);
      if (product && product.name !== record.name) throw new Error(`Product slug/name conflict: ${record.slug}`);
      if (!product) {
        product = await tx.product.create({ data: { name: record.name, slug: record.slug, status: 'DRAFT' }, select: { id: true, slug: true, name: true } });
        productBySlug.set(record.slug, product);
        createdProducts++;
      }

      const categoryId = categoryByPath.get(record.categoryProposal);
      const productTypeId = typeByName.get(record.productTypeProposal);
      const brandName = brandOverrides.get(record.stt) ?? record.brandProposal;
      const brandId = brandName ? brandByName.get(brandName.toLowerCase()) : undefined;
      await tx.product.update({ where: { id: product.id }, data: { productTypeId: productTypeId ?? null, ...(brandId ? { brandId } : {}) } });
      if (categoryId) await tx.productCategory.upsert({ where: { productId_categoryId: { productId: product.id, categoryId } }, create: { productId: product.id, categoryId }, update: {} });
      assignedProducts++;

      const price = selectedByStt.get(record.stt);
      if (price) {
        const sku = `CAT-EST-${record.stt}`;
        const variant = await tx.productVariant.upsert({
          where: { sku },
          create: { productId: product.id, sku, isDefault: true, pricingMode: 'FIXED', price: price.price, condition: 'NEW', status: 'ACTIVE', inventoryMode: 'ORDER_ON_REQUEST' },
          update: { productId: product.id, isDefault: true, pricingMode: 'FIXED', price: price.price, condition: 'NEW', status: 'ACTIVE', inventoryMode: 'ORDER_ON_REQUEST', deletedAt: null },
          select: { id: true },
        });
        const otherDefaults = await tx.productVariant.findMany({ where: { productId: product.id, id: { not: variant.id }, isDefault: true }, select: { id: true } });
        for (const other of otherDefaults) await tx.productVariant.update({ where: { id: other.id }, data: { isDefault: false } });
        await tx.product.update({ where: { id: product.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
        publishedProducts++;
      }
    }
    return { createdProducts, assignedProducts, publishedProducts, inferredBrands: brandOverrides.size, productsWithoutBrand: records.filter((r) => !brandOverrides.has(r.stt) && !r.brandProposal).length, taxonomy: { productTypes: typeByName.size, categories: categoryByPath.size, brands: brandByName.size } };
  }, { timeout: 120_000, maxWait: 15_000 });

  const manifest = { ...summary, ...result, generatedAt: new Date().toISOString(), prices: pricePlan };
  fs.writeFileSync('/tmp/catalog-enrichment-manifest.json', JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({ ...summary, ...result, manifest: '/tmp/catalog-enrichment-manifest.json' }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
