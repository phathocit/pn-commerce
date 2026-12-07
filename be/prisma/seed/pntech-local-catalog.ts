import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set.');
const target = new URL(databaseUrl);
if (target.pathname !== '/pntech' || !['127.0.0.1', 'localhost'].includes(target.hostname)) {
  throw new Error('Refusing to write: this catalog script only targets the local pntech database at 127.0.0.1/localhost.');
}

const categoryData = [
  { slug: 'laptop', name: 'Laptop', sortOrder: 1 },
  { slug: 'pc-may-tinh-de-ban', name: 'Máy tính để bàn', sortOrder: 2 },
  { slug: 'man-hinh', name: 'Màn hình', sortOrder: 3 },
  { slug: 'linh-kien-may-tinh', name: 'Linh kiện máy tính', sortOrder: 4 },
  { slug: 'phu-kien-may-tinh', name: 'Phụ kiện máy tính', sortOrder: 5 },
  { slug: 'thiet-bi-mang', name: 'Thiết bị mạng', sortOrder: 6 },
  { slug: 'laptop-hoc-tap', name: 'Laptop học tập & văn phòng', parent: 'laptop', sortOrder: 1 },
  { slug: 'laptop-gaming', name: 'Laptop gaming & sáng tạo', parent: 'laptop', sortOrder: 2 },
  { slug: 'pc-gaming', name: 'PC gaming', parent: 'pc-may-tinh-de-ban', sortOrder: 1 },
  { slug: 'pc-van-phong', name: 'PC văn phòng', parent: 'pc-may-tinh-de-ban', sortOrder: 2 },
  { slug: 'pc-do-hoa', name: 'PC đồ họa & workstation', parent: 'pc-may-tinh-de-ban', sortOrder: 3 },
  { slug: 'man-hinh-gaming', name: 'Màn hình gaming', parent: 'man-hinh', sortOrder: 1 },
  { slug: 'man-hinh-van-phong', name: 'Màn hình văn phòng', parent: 'man-hinh', sortOrder: 2 },
  { slug: 'cpu', name: 'CPU - Bộ vi xử lý', parent: 'linh-kien-may-tinh', sortOrder: 1 },
  { slug: 'gpu', name: 'Card đồ họa', parent: 'linh-kien-may-tinh', sortOrder: 2 },
  { slug: 'mainboard', name: 'Bo mạch chủ', parent: 'linh-kien-may-tinh', sortOrder: 3 },
  { slug: 'ram', name: 'RAM - Bộ nhớ', parent: 'linh-kien-may-tinh', sortOrder: 4 },
  { slug: 'ssd', name: 'SSD - Lưu trữ', parent: 'linh-kien-may-tinh', sortOrder: 5 },
  { slug: 'chuot-ban-phim', name: 'Chuột & bàn phím', parent: 'phu-kien-may-tinh', sortOrder: 1 },
  { slug: 'tai-nghe-am-thanh', name: 'Tai nghe & âm thanh', parent: 'phu-kien-may-tinh', sortOrder: 2 },
  { slug: 'may-in', name: 'Máy in', parent: 'phu-kien-may-tinh', sortOrder: 3 },
] as const;

const brands = [
  ['asus', 'ASUS'], ['lenovo', 'Lenovo'], ['dell', 'Dell'], ['samsung', 'Samsung'],
  ['intel', 'Intel'], ['amd', 'AMD'], ['kingston', 'Kingston'], ['logitech', 'Logitech'],
  ['tp-link', 'TP-Link'], ['hp', 'HP'], ['lg', 'LG'],
] as const;

const productTypes = [
  ['laptop', 'Laptop'], ['desktop-pc', 'Máy tính để bàn'], ['monitor', 'Màn hình'],
  ['cpu', 'Bộ vi xử lý'], ['ram', 'Bộ nhớ RAM'], ['ssd', 'Ổ cứng SSD'],
  ['keyboard-mouse', 'Chuột và bàn phím'], ['router', 'Thiết bị mạng'], ['printer', 'Máy in'],
] as const;

const products = [
  { slug: 'pntech-demo-asus-vivobook-15', name: 'ASUS Vivobook 15', brand: 'asus', type: 'laptop', parent: 'laptop', child: 'laptop-hoc-tap', summary: 'Laptop đa dụng cho học tập, công việc văn phòng và sử dụng hằng ngày.' },
  { slug: 'pntech-demo-asus-tuf-gaming-a15', name: 'ASUS TUF Gaming A15', brand: 'asus', type: 'laptop', parent: 'laptop', child: 'laptop-gaming', summary: 'Laptop gaming với đồ họa rời và màn hình tần số quét cao.' },
  { slug: 'pntech-demo-lenovo-ideapad-slim-5', name: 'Lenovo IdeaPad Slim 5', brand: 'lenovo', type: 'laptop', parent: 'laptop', child: 'laptop-hoc-tap', summary: 'Laptop mỏng nhẹ cho học tập và làm việc linh hoạt.' },
  { slug: 'pntech-demo-dell-inspiron-14', name: 'Dell Inspiron 14', brand: 'dell', type: 'laptop', parent: 'laptop', child: 'laptop-hoc-tap', summary: 'Laptop 14 inch gọn nhẹ cho nhu cầu làm việc hằng ngày.' },
  { slug: 'pntech-demo-pc-gaming-ryzen-rtx', name: 'PC Gaming Ryzen 5 / RTX 4060', brand: 'amd', type: 'desktop-pc', parent: 'pc-may-tinh-de-ban', child: 'pc-gaming', summary: 'Cấu hình PC gaming mẫu với CPU AMD và đồ họa RTX.' },
  { slug: 'pntech-demo-pc-office-core-i5', name: 'PC văn phòng Core i5', brand: 'intel', type: 'desktop-pc', parent: 'pc-may-tinh-de-ban', child: 'pc-van-phong', summary: 'Máy tính để bàn mẫu cho công việc văn phòng và học tập.' },
  { slug: 'pntech-demo-pc-workstation', name: 'PC đồ họa Workstation', brand: 'amd', type: 'desktop-pc', parent: 'pc-may-tinh-de-ban', child: 'pc-do-hoa', summary: 'Cấu hình tham khảo cho thiết kế, dựng hình và đa nhiệm.' },
  { slug: 'pntech-demo-dell-pro-24', name: 'Dell Pro 24 P2425H', brand: 'dell', type: 'monitor', parent: 'man-hinh', child: 'man-hinh-van-phong', summary: 'Màn hình 24 inch hướng đến công việc và học tập.' },
  { slug: 'pntech-demo-samsung-odyssey-g5', name: 'Samsung Odyssey G5 27 inch', brand: 'samsung', type: 'monitor', parent: 'man-hinh', child: 'man-hinh-gaming', summary: 'Màn hình QHD dành cho chơi game và giải trí.' },
  { slug: 'pntech-demo-intel-core-i5-14400f', name: 'Intel Core i5-14400F', brand: 'intel', type: 'cpu', parent: 'linh-kien-may-tinh', child: 'cpu', summary: 'Bộ vi xử lý cho máy tính để bàn đa dụng.' },
  { slug: 'pntech-demo-amd-ryzen-7-7700', name: 'AMD Ryzen 7 7700', brand: 'amd', type: 'cpu', parent: 'linh-kien-may-tinh', child: 'cpu', summary: 'Bộ vi xử lý đa nhân cho chơi game và đa nhiệm.' },
  { slug: 'pntech-demo-kingston-fury-ddr5', name: 'Kingston FURY Beast DDR5 16GB', brand: 'kingston', type: 'ram', parent: 'linh-kien-may-tinh', child: 'ram', summary: 'Bộ nhớ DDR5 cho máy tính để bàn.' },
  { slug: 'pntech-demo-kingston-nv2-1tb', name: 'Kingston NV2 1TB NVMe', brand: 'kingston', type: 'ssd', parent: 'linh-kien-may-tinh', child: 'ssd', summary: 'Ổ cứng SSD NVMe dung lượng 1TB.' },
  { slug: 'pntech-demo-logitech-mk850', name: 'Logitech MK850 Performance', brand: 'logitech', type: 'keyboard-mouse', parent: 'phu-kien-may-tinh', child: 'chuot-ban-phim', summary: 'Bộ bàn phím và chuột không dây cho nhiều thiết bị.' },
  { slug: 'pntech-demo-tplink-archer-ax55', name: 'TP-Link Archer AX55', brand: 'tp-link', type: 'router', parent: 'thiet-bi-mang', child: null, summary: 'Router Wi-Fi 6 cho gia đình và văn phòng nhỏ.' },
  { slug: 'pntech-demo-hp-laserjet-4003dn', name: 'HP LaserJet Pro 4003dn', brand: 'hp', type: 'printer', parent: 'phu-kien-may-tinh', child: 'may-in', summary: 'Máy in laser đơn sắc cho nhóm làm việc.' },
] as const;

async function main() {
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });
  try {
    const actualDb = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (actualDb[0]?.name !== 'pntech') throw new Error('Refusing to write: connected database is not pntech.');
    const categoryIds = new Map<string, string>();
    for (const category of categoryData) {
      if ('parent' in category) continue;
      const found = await prisma.category.findUnique({ where: { slug: category.slug } });
      const row = found ?? await prisma.category.create({ data: { ...category, status: 'ACTIVE' } });
      categoryIds.set(category.slug, row.id);
    }
    for (const category of categoryData) {
      if (!('parent' in category)) continue;
      const parentId = categoryIds.get(category.parent);
      if (!parentId) throw new Error('Missing parent category ' + category.parent);
      const found = await prisma.category.findUnique({ where: { slug: category.slug } });
      const row = found
        ? await prisma.category.update({ where: { id: found.id }, data: { name: category.name, sortOrder: category.sortOrder, parentId, status: 'ACTIVE', deletedAt: null } })
        : await prisma.category.create({ data: { slug: category.slug, name: category.name, sortOrder: category.sortOrder, parentId, status: 'ACTIVE' } });
      categoryIds.set(category.slug, row.id);
    }
    const brandIds = new Map<string, string>();
    for (const [slug, name] of brands) {
      const row = await prisma.brand.findUnique({ where: { slug } }) ?? await prisma.brand.create({ data: { slug, name, status: 'ACTIVE' } });
      brandIds.set(slug, row.id);
    }
    const typeIds = new Map<string, string>();
    for (const [slug, name] of productTypes) {
      const typeSlug = `pntech-${slug}`;
      const row = await prisma.productType.findUnique({ where: { slug: typeSlug } }) ?? await prisma.productType.create({ data: { slug: typeSlug, name } });
      typeIds.set(slug, row.id);
    }

    for (const item of products) {
      const brandId = brandIds.get(item.brand)!;
      const productTypeId = typeIds.get(item.type)!;
      const note = 'Catalog mẫu PNTECH tạo để dựng giao diện local. Giá, tình trạng hàng, ảnh và cấu hình chi tiết cần được xác nhận trước khi kinh doanh.';
      const product = await prisma.product.upsert({
        where: { slug: item.slug },
        update: { name: item.name, shortDescription: item.summary, description: `${item.summary} ${note}`, status: 'PUBLISHED', brandId, productTypeId, publishedAt: new Date(), deletedAt: null },
        create: { slug: item.slug, name: item.name, shortDescription: item.summary, description: `${item.summary} ${note}`, status: 'PUBLISHED', brandId, productTypeId, publishedAt: new Date() },
      });
      const assignedCategories: string[] = [item.parent];
      if (item.child) assignedCategories.push(item.child);
      for (const slug of assignedCategories) {
        const categoryId = categoryIds.get(slug);
        if (!categoryId) throw new Error('Missing category ' + slug);
        await prisma.productCategory.upsert({
          where: { productId_categoryId: { productId: product.id, categoryId } },
          update: {},
          create: { productId: product.id, categoryId },
        });
      }
      const sku = `PNTECH-DEMO-${item.slug.replace('pntech-demo-', '').toUpperCase()}`;
      await prisma.productVariant.upsert({
        where: { sku },
        update: { productId: product.id, isDefault: true, pricingMode: 'CONTACT', price: null, condition: 'NEW', status: 'ACTIVE', inventoryMode: 'ORDER_ON_REQUEST', deletedAt: null },
        create: { productId: product.id, sku, isDefault: true, pricingMode: 'CONTACT', price: null, condition: 'NEW', status: 'ACTIVE', inventoryMode: 'ORDER_ON_REQUEST' },
      });
    }
    console.log(`PNTECH local catalog applied to database pntech: ${products.length} sample products, ${categoryData.length} categories. Prices and stock are unset; existing orders and users were not modified.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
