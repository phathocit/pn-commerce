import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import { hashPassword } from '../../src/infrastructure/security/password.util';

const categories = [
  { slug: 'laptop', name: 'Laptop', sortOrder: 1 },
  { slug: 'pc-may-tinh-de-ban', name: 'Máy tính để bàn', sortOrder: 2 },
  { slug: 'man-hinh', name: 'Màn hình', sortOrder: 3 },
  { slug: 'linh-kien-may-tinh', name: 'Linh kiện máy tính', sortOrder: 4 },
  { slug: 'thiet-bi-mang', name: 'Thiết bị mạng', sortOrder: 5 },
  { slug: 'phu-kien-may-tinh', name: 'Phụ kiện máy tính', sortOrder: 6 },
] as const;

const brands = [
  { slug: 'asus', name: 'ASUS' },
  { slug: 'lenovo', name: 'Lenovo' },
  { slug: 'hp', name: 'HP' },
  { slug: 'dell', name: 'Dell' },
  { slug: 'acer', name: 'Acer' },
  { slug: 'samsung', name: 'Samsung' },
  { slug: 'lg', name: 'LG' },
  { slug: 'intel', name: 'Intel' },
  { slug: 'amd', name: 'AMD' },
  { slug: 'kingston', name: 'Kingston' },
  { slug: 'tp-link', name: 'TP-Link' },
  { slug: 'logitech', name: 'Logitech' },
] as const;

const productTypes = [
  { slug: 'laptop', name: 'Laptop' },
  { slug: 'desktop-pc', name: 'Máy tính để bàn' },
  { slug: 'monitor', name: 'Màn hình' },
  { slug: 'cpu', name: 'Bộ vi xử lý' },
  { slug: 'ram', name: 'Bộ nhớ RAM' },
  { slug: 'ssd', name: 'Ổ cứng SSD' },
  { slug: 'router', name: 'Router Wi-Fi' },
  { slug: 'keyboard-mouse', name: 'Bàn phím và chuột' },
  { slug: 'printer', name: 'Máy in' },
] as const;

// Product type specification schemas used by the admin form, filters and product details.
const specificationSchemas = {
  laptop: [
    { key: 'processor', label: 'Bộ xử lý', dataType: 'TEXT', isFilterable: true },
    { key: 'memory', label: 'Bộ nhớ RAM', dataType: 'TEXT', isFilterable: true },
    { key: 'storage', label: 'Ổ lưu trữ', dataType: 'TEXT', isFilterable: true },
    { key: 'display', label: 'Màn hình', dataType: 'TEXT', isFilterable: true },
    { key: 'graphics', label: 'Đồ họa', dataType: 'TEXT', isFilterable: true },
  ],
  'desktop-pc': [
    { key: 'processor', label: 'Bộ xử lý', dataType: 'TEXT', isFilterable: true },
    { key: 'memory', label: 'Bộ nhớ RAM', dataType: 'TEXT', isFilterable: true },
    { key: 'storage', label: 'Ổ lưu trữ', dataType: 'TEXT', isFilterable: true },
    { key: 'graphics', label: 'Đồ họa', dataType: 'TEXT', isFilterable: true },
    { key: 'form_factor', label: 'Kiểu máy', dataType: 'TEXT', isFilterable: false },
  ],
  monitor: [
    { key: 'size', label: 'Kích thước màn hình', dataType: 'NUMBER', unit: 'inch', isFilterable: true },
    { key: 'resolution', label: 'Độ phân giải', dataType: 'TEXT', isFilterable: true },
    { key: 'panel', label: 'Tấm nền', dataType: 'TEXT', isFilterable: true },
    { key: 'refresh_rate', label: 'Tần số quét', dataType: 'NUMBER', unit: 'Hz', isFilterable: true },
    { key: 'response_time', label: 'Thời gian phản hồi', dataType: 'TEXT', isFilterable: false },
  ],
  cpu: [
    { key: 'cores', label: 'Số nhân', dataType: 'NUMBER', unit: 'nhân', isFilterable: true },
    { key: 'threads', label: 'Số luồng', dataType: 'NUMBER', unit: 'luồng', isFilterable: true },
    { key: 'max_frequency', label: 'Xung nhịp tối đa', dataType: 'NUMBER', unit: 'GHz', isFilterable: true },
    { key: 'socket', label: 'Socket', dataType: 'TEXT', isFilterable: true },
    { key: 'cache', label: 'Bộ nhớ đệm L3', dataType: 'NUMBER', unit: 'MB', isFilterable: false },
  ],
  ram: [
    { key: 'capacity', label: 'Dung lượng', dataType: 'NUMBER', unit: 'GB', isFilterable: true },
    { key: 'memory_type', label: 'Chuẩn bộ nhớ', dataType: 'TEXT', isFilterable: true },
    { key: 'speed', label: 'Tốc độ', dataType: 'NUMBER', unit: 'MT/s', isFilterable: true },
    { key: 'latency', label: 'Độ trễ CAS', dataType: 'TEXT', isFilterable: false },
    { key: 'form_factor', label: 'Kiểu thanh', dataType: 'TEXT', isFilterable: true },
  ],
  ssd: [
    { key: 'capacity', label: 'Dung lượng', dataType: 'NUMBER', unit: 'GB', isFilterable: true },
    { key: 'interface', label: 'Giao tiếp', dataType: 'TEXT', isFilterable: true },
    { key: 'form_factor', label: 'Kích thước', dataType: 'TEXT', isFilterable: true },
    { key: 'read_speed', label: 'Tốc độ đọc tuần tự', dataType: 'NUMBER', unit: 'MB/s', isFilterable: false },
    { key: 'write_speed', label: 'Tốc độ ghi tuần tự', dataType: 'NUMBER', unit: 'MB/s', isFilterable: false },
  ],
  router: [
    { key: 'wifi_standard', label: 'Chuẩn Wi-Fi', dataType: 'TEXT', isFilterable: true },
    { key: 'wifi_speed', label: 'Tốc độ Wi-Fi tổng hợp', dataType: 'TEXT', isFilterable: false },
    { key: 'ethernet_ports', label: 'Cổng Ethernet', dataType: 'TEXT', isFilterable: false },
    { key: 'mesh', label: 'Hỗ trợ Mesh', dataType: 'BOOLEAN', isFilterable: true },
  ],
  'keyboard-mouse': [
    { key: 'connection', label: 'Kết nối', dataType: 'TEXT', isFilterable: true },
    { key: 'wireless_range', label: 'Phạm vi không dây', dataType: 'NUMBER', unit: 'm', isFilterable: false },
    { key: 'device_switching', label: 'Chuyển đổi thiết bị', dataType: 'TEXT', isFilterable: false },
    { key: 'keyboard_battery', label: 'Pin bàn phím', dataType: 'TEXT', isFilterable: false },
  ],
  printer: [
    { key: 'print_technology', label: 'Công nghệ in', dataType: 'TEXT', isFilterable: true },
    { key: 'print_speed', label: 'Tốc độ in A4', dataType: 'NUMBER', unit: 'trang/phút', isFilterable: true },
    { key: 'resolution', label: 'Độ phân giải tối đa', dataType: 'TEXT', isFilterable: false },
    { key: 'duplex', label: 'In hai mặt tự động', dataType: 'BOOLEAN', isFilterable: true },
    { key: 'connectivity', label: 'Kết nối', dataType: 'TEXT', isFilterable: false },
  ],
} as const;

const productSpecifications: Record<string, Record<string, string | number | boolean>> = {
  'stg-asus-vivobook-15-x1504': { processor: 'Intel Core i5-1335U (10 nhân, 12 luồng)', memory: '16GB DDR4 (8GB onboard + 8GB SO-DIMM)', storage: '512GB M.2 NVMe PCIe 4.0', display: '15.6 inch FHD (1920×1080), 60Hz, 250 nit', graphics: 'Intel Iris Xe Graphics' },
  'stg-asus-tuf-gaming-a15': { processor: 'AMD Ryzen 7 7435HS (8 nhân, 16 luồng, tối đa 4.5GHz)', memory: '16GB DDR5-4800', storage: '512GB M.2 NVMe PCIe 4.0', display: '15.6 inch FHD (1920×1080), 144Hz', graphics: 'NVIDIA GeForce RTX 4060 Laptop GPU 8GB, tối đa 140W' },
  'stg-asus-rog-strix-g16': { processor: 'Intel Core i9-13980HX (24 nhân, 32 luồng)', memory: '16GB DDR5-4800', storage: '1TB M.2 NVMe PCIe 4.0', display: '16 inch QHD+ (2560×1600), 240Hz', graphics: 'NVIDIA GeForce RTX 4060 Laptop GPU 8GB' },
  'stg-lenovo-ideapad-slim-5': { processor: 'Intel Core Ultra 5 125H (14 nhân, 18 luồng)', memory: '16GB LPDDR5x-7467, hàn trên bo mạch', storage: '1TB M.2 2242 NVMe PCIe 4.0', display: '16 inch OLED 2048×1280, 120Hz, 400 nit', graphics: 'Intel Arc Graphics tích hợp' },
  'stg-lenovo-thinkpad-e14': { processor: 'AMD Ryzen 5 7535U (6 nhân, 12 luồng, tối đa 4.55GHz)', memory: '16GB DDR5-4800 SO-DIMM', storage: '512GB M.2 2242 NVMe PCIe 4.0 x4', display: '14 inch FHD (1920×1080), IPS', graphics: 'AMD Radeon 660M tích hợp' },
  'stg-hp-240-g10': { processor: 'Intel Core i5-1335U (10 nhân, 12 luồng)', memory: '16GB DDR4', storage: '512GB PCIe NVMe SSD', display: '14 inch FHD (1920×1080)', graphics: 'Intel Iris Xe Graphics' },
  'stg-dell-inspiron-14-5440': { processor: 'Intel Core i5-1334U (10 nhân, 12 luồng, tối đa 4.6GHz)', memory: '16GB DDR5-4400', storage: '512GB M.2 NVMe SSD', display: '14 inch FHD+ (1920×1200)', graphics: 'Intel Iris Xe Graphics' },
  'stg-acer-aspire-5-a515': { processor: 'Intel Core i7-1355U (10 nhân, 12 luồng)', memory: '16GB LPDDR5', storage: '512GB PCIe NVMe SSD', display: '15.6 inch FHD (1920×1080), 60Hz', graphics: 'Intel Iris Xe Graphics' },
  'stg-pc-office-core-i5': { processor: 'Intel Core i5-14400 (10 nhân, 16 luồng)', memory: '16GB DDR5-4800', storage: 'SSD NVMe 512GB', graphics: 'Intel UHD Graphics 730 tích hợp', form_factor: 'Máy bộ cấu hình mẫu; thùng Tower' },
  'stg-pc-gaming-ryzen-5-rtx-4060': { processor: 'AMD Ryzen 5 7600 (6 nhân, 12 luồng, tối đa 5.1GHz)', memory: '32GB DDR5-6000 (2×16GB)', storage: 'SSD NVMe PCIe 4.0 1TB', graphics: 'NVIDIA GeForce RTX 4060 8GB', form_factor: 'Máy bộ cấu hình mẫu; thùng Tower' },
  'stg-dell-optiplex-tower': { processor: 'Intel Core i5-14500 (14 nhân, 20 luồng, tối đa 5.0GHz)', memory: '16GB DDR5-4800', storage: 'SSD NVMe 512GB', graphics: 'Intel UHD Graphics 770 tích hợp', form_factor: 'Dell OptiPlex Tower 7020' },
  'stg-workstation-custom': { processor: 'AMD Ryzen 9 7950X (16 nhân, 32 luồng)', memory: '64GB DDR5-6000 (2×32GB)', storage: 'SSD NVMe PCIe 4.0 2TB', graphics: 'NVIDIA GeForce RTX 4070 SUPER 12GB', form_factor: 'Cấu hình workstation mẫu; linh kiện tùy chọn theo dự án' },
  'stg-dell-monitor-p2425h': { size: 23.8, resolution: '1920×1080 (Full HD)', panel: 'IPS', refresh_rate: 100, response_time: '5ms (GtG, chế độ nhanh)' },
  'stg-samsung-odyssey-g5-27': { size: 27, resolution: '2560×1440 (QHD)', panel: 'VA, màn hình phẳng', refresh_rate: 165, response_time: '1ms (MPRT)' },
  'stg-lg-ultragear-24gn60r': { size: 23.8, resolution: '1920×1080 (Full HD)', panel: 'IPS', refresh_rate: 144, response_time: '1ms (GtG)' },
  'stg-intel-core-i5-14400f': { cores: 10, threads: 16, max_frequency: 4.7, socket: 'FCLGA1700', cache: 20 },
  'stg-amd-ryzen-7-7700': { cores: 8, threads: 16, max_frequency: 5.3, socket: 'AM5', cache: 32 },
  'stg-kingston-fury-beast-ddr5-16gb': { capacity: 16, memory_type: 'DDR5', speed: 5600, latency: 'CL40', form_factor: 'DIMM 288-pin' },
  'stg-kingston-nv2-1tb': { capacity: 1000, interface: 'PCIe 4.0 x4, NVMe', form_factor: 'M.2 2280', read_speed: 3500, write_speed: 2100 },
  'stg-samsung-990-evo-1tb': { capacity: 1000, interface: 'PCIe 4.0 x4 / PCIe 5.0 x2, NVMe 2.0', form_factor: 'M.2 2280', read_speed: 5000, write_speed: 4200 },
  'stg-tplink-archer-ax55': { wifi_standard: 'Wi-Fi 6 (802.11ax)', wifi_speed: 'AX3000: 2402Mbps (5GHz) + 574Mbps (2.4GHz)', ethernet_ports: '1× Gigabit WAN + 4× Gigabit LAN', mesh: true },
  'stg-tplink-deco-x50-2-pack': { wifi_standard: 'Wi-Fi 6 (802.11ax)', wifi_speed: 'AX3000: 2402Mbps (5GHz) + 574Mbps (2.4GHz) mỗi node', ethernet_ports: '3× Gigabit Ethernet mỗi node', mesh: true },
  'stg-logitech-mk850': { connection: 'Bluetooth Low Energy và 2.4GHz qua USB receiver', wireless_range: 10, device_switching: 'Kết nối tối đa 3 thiết bị', keyboard_battery: '2 pin AAA; thời lượng công bố đến 36 tháng' },
  'stg-hp-laserjet-pro-4003dn': { print_technology: 'Laser đơn sắc', print_speed: 40, resolution: '1200×1200 dpi', duplex: true, connectivity: 'Gigabit Ethernet, USB 2.0' },
};

const products = [
  { slug: 'stg-asus-vivobook-15-x1504', name: 'ASUS Vivobook 15 X1504', brand: 'asus', category: 'laptop', type: 'laptop', price: 15990000, stock: 8, summary: 'Laptop 15.6 inch cho học tập và văn phòng.' },
  { slug: 'stg-asus-tuf-gaming-a15', name: 'ASUS TUF Gaming A15', brand: 'asus', category: 'laptop', type: 'laptop', price: 28990000, stock: 4, summary: 'Laptop gaming với đồ họa rời và màn hình tần số quét cao.' },
  { slug: 'stg-asus-rog-strix-g16', name: 'ASUS ROG Strix G16', brand: 'asus', category: 'laptop', type: 'laptop', price: 42990000, stock: 0, summary: 'Laptop hiệu năng cao dành cho chơi game và sáng tạo nội dung.' },
  { slug: 'stg-lenovo-ideapad-slim-5', name: 'Lenovo IdeaPad Slim 5', brand: 'lenovo', category: 'laptop', type: 'laptop', price: 21490000, stock: 6, summary: 'Laptop mỏng nhẹ, phù hợp làm việc linh hoạt.' },
  { slug: 'stg-lenovo-thinkpad-e14', name: 'Lenovo ThinkPad E14 Gen 6', brand: 'lenovo', category: 'laptop', type: 'laptop', price: 25990000, stock: 3, summary: 'Laptop doanh nghiệp với thiết kế bền bỉ và bảo mật.' },
  { slug: 'stg-hp-240-g10', name: 'HP 240 G10', brand: 'hp', category: 'laptop', type: 'laptop', price: 14990000, stock: 10, summary: 'Laptop phổ thông cho nhu cầu học tập và văn phòng.' },
  { slug: 'stg-dell-inspiron-14-5440', name: 'Dell Inspiron 14 5440', brand: 'dell', category: 'laptop', type: 'laptop', price: 22990000, stock: 5, summary: 'Laptop 14 inch gọn nhẹ cho công việc hằng ngày.' },
  { slug: 'stg-acer-aspire-5-a515', name: 'Acer Aspire 5 A515', brand: 'acer', category: 'laptop', type: 'laptop', price: 17990000, stock: 7, summary: 'Laptop đa dụng với màn hình lớn và nhiều cổng kết nối.' },
  { slug: 'stg-pc-office-core-i5', name: 'PC văn phòng Core i5', brand: 'intel', category: 'pc-may-tinh-de-ban', type: 'desktop-pc', price: 16990000, stock: 5, summary: 'Máy tính để bàn cho tác vụ văn phòng và quản lý dữ liệu.' },
  { slug: 'stg-pc-gaming-ryzen-5-rtx-4060', name: 'PC Gaming Ryzen 5 / RTX 4060', brand: 'amd', category: 'pc-may-tinh-de-ban', type: 'desktop-pc', price: 32990000, stock: 2, summary: 'Cấu hình chơi game với card đồ họa RTX 4060.' },
  { slug: 'stg-dell-optiplex-tower', name: 'Dell OptiPlex Tower', brand: 'dell', category: 'pc-may-tinh-de-ban', type: 'desktop-pc', price: 0, stock: 0, summary: 'Máy tính đồng bộ cho văn phòng và doanh nghiệp.' },
  { slug: 'stg-workstation-custom', name: 'Workstation đồ họa tùy chỉnh', brand: 'asus', category: 'pc-may-tinh-de-ban', type: 'desktop-pc', price: null, stock: 0, summary: 'Tư vấn cấu hình workstation theo phần mềm và nhu cầu.' },
  { slug: 'stg-dell-monitor-p2425h', name: 'Dell Pro 24 P2425H', brand: 'dell', category: 'man-hinh', type: 'monitor', price: 5690000, stock: 8, summary: 'Màn hình 24 inch Full HD cho làm việc và học tập.' },
  { slug: 'stg-samsung-odyssey-g5-27', name: 'Samsung Odyssey G5 27 inch', brand: 'samsung', category: 'man-hinh', type: 'monitor', price: 7290000, stock: 4, summary: 'Màn hình gaming QHD cong, tần số quét cao.' },
  { slug: 'stg-lg-ultragear-24gn60r', name: 'LG UltraGear 24GN60R', brand: 'lg', category: 'man-hinh', type: 'monitor', price: 4490000, stock: 0, summary: 'Màn hình gaming 24 inch với thời gian phản hồi nhanh.' },
  { slug: 'stg-intel-core-i5-14400f', name: 'Intel Core i5-14400F', brand: 'intel', category: 'linh-kien-may-tinh', type: 'cpu', price: 5190000, stock: 12, summary: 'Bộ vi xử lý Intel Core thế hệ 14 cho máy tính để bàn.' },
  { slug: 'stg-amd-ryzen-7-7700', name: 'AMD Ryzen 7 7700', brand: 'amd', category: 'linh-kien-may-tinh', type: 'cpu', price: 7990000, stock: 6, summary: 'Bộ vi xử lý 8 nhân cho gaming và đa nhiệm.' },
  { slug: 'stg-kingston-fury-beast-ddr5-16gb', name: 'Kingston FURY Beast DDR5 16GB', brand: 'kingston', category: 'linh-kien-may-tinh', type: 'ram', price: 1290000, stock: 20, summary: 'Bộ nhớ DDR5 16GB cho máy tính để bàn.' },
  { slug: 'stg-kingston-nv2-1tb', name: 'Kingston NV2 1TB NVMe', brand: 'kingston', category: 'linh-kien-may-tinh', type: 'ssd', price: 1790000, stock: 15, summary: 'Ổ cứng SSD NVMe 1TB cho máy tính và laptop.' },
  { slug: 'stg-samsung-990-evo-1tb', name: 'Samsung 990 EVO 1TB', brand: 'samsung', category: 'linh-kien-may-tinh', type: 'ssd', price: 2690000, stock: 9, summary: 'SSD NVMe tốc độ cao dành cho nâng cấp hệ thống.' },
  { slug: 'stg-tplink-archer-ax55', name: 'TP-Link Archer AX55', brand: 'tp-link', category: 'thiet-bi-mang', type: 'router', price: 2490000, stock: 7, summary: 'Router Wi-Fi 6 cho gia đình và văn phòng nhỏ.' },
  { slug: 'stg-tplink-deco-x50-2-pack', name: 'TP-Link Deco X50 (2-pack)', brand: 'tp-link', category: 'thiet-bi-mang', type: 'router', price: 4290000, stock: 3, summary: 'Bộ Wi-Fi mesh phủ sóng rộng cho nhà nhiều tầng.' },
  { slug: 'stg-logitech-mk850', name: 'Logitech MK850 Performance', brand: 'logitech', category: 'phu-kien-may-tinh', type: 'keyboard-mouse', price: 1890000, stock: 11, summary: 'Bộ bàn phím và chuột không dây cho nhiều thiết bị.' },
  { slug: 'stg-hp-laserjet-pro-4003dn', name: 'HP LaserJet Pro 4003dn', brand: 'hp', category: 'phu-kien-may-tinh', type: 'printer', price: 0, stock: 0, summary: 'Máy in laser mạng cho nhóm làm việc và doanh nghiệp.' },
] as const;

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set in environment.');
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    console.log('Seeding default roles...');
    const roleIds = new Map<string, string>();

    for (const role of [
      { roleName: 'ADMIN', description: 'Quản trị viên hệ thống' },
      { roleName: 'CUSTOMER', description: 'Khách hàng' },
    ]) {
      const upserted = await prisma.role.upsert({
        where: { roleName: role.roleName },
        update: { description: role.description },
        create: role,
      });
      roleIds.set(upserted.roleName, upserted.id);
    }

    const seedAdminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD;
    if (Boolean(seedAdminEmail) !== Boolean(seedAdminPassword)) {
      throw new Error('Set both SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to seed an administrator.');
    }
    if (seedAdminEmail && seedAdminPassword) {
      const minimumPasswordLength = process.env.NODE_ENV === 'production' ? 16 : 8;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(seedAdminEmail)) {
        throw new Error('SEED_ADMIN_EMAIL must be a valid email address.');
      }
      if (seedAdminPassword.length < minimumPasswordLength) {
        throw new Error(`SEED_ADMIN_PASSWORD must contain at least ${minimumPasswordLength} characters.`);
      }
      console.log(`Seeding administrator account ${seedAdminEmail}...`);
      const passwordHash = await hashPassword(seedAdminPassword);
      await prisma.user.upsert({
        where: { email: seedAdminEmail },
        update: {
          fullName: 'Quản trị viên PNTECH',
          passwordHash,
          passwordChangedAt: new Date(),
          roleId: roleIds.get('ADMIN')!,
          status: 'ACTIVE',
          deletedAt: null,
        },
        create: {
          fullName: 'Quản trị viên PNTECH',
          email: seedAdminEmail,
          passwordHash,
          passwordChangedAt: new Date(),
          roleId: roleIds.get('ADMIN')!,
          status: 'ACTIVE',
        },
      });
    }

    if (process.env.SEED_TEST_CATALOG === 'true') {
      console.log('Seeding staging catalog test data...');
      const categoryIds = new Map<string, string>();
      for (const category of categories) {
        const record = await prisma.category.upsert({
          where: { slug: category.slug },
          update: {
            name: category.name,
            sortOrder: category.sortOrder,
            status: 'ACTIVE',
            deletedAt: null,
          },
          create: { ...category, status: 'ACTIVE' },
        });
        categoryIds.set(category.slug, record.id);
      }

      const brandIds = new Map<string, string>();
      for (const brand of brands) {
        const record = await prisma.brand.upsert({
          where: { slug: brand.slug },
          update: { name: brand.name, status: 'ACTIVE', deletedAt: null },
          create: { ...brand, status: 'ACTIVE' },
        });
        brandIds.set(brand.slug, record.id);
      }

      const productTypeIds = new Map<string, string>();
      for (const type of productTypes) {
        const record = await prisma.productType.upsert({
          where: { slug: type.slug },
          update: { name: type.name, deletedAt: null },
          create: type,
        });
        productTypeIds.set(type.slug, record.id);
      }

      const specificationDefinitionIds = new Map<
        string,
        Map<string, { id: string; dataType: 'TEXT' | 'NUMBER' | 'BOOLEAN' }>
      >();
      for (const type of productTypes) {
        const productTypeId = productTypeIds.get(type.slug)!;
        const group = await prisma.specificationGroup.upsert({
          where: { productTypeId_name: { productTypeId, name: 'Thông số kỹ thuật' } },
          update: { sortOrder: 1 },
          create: { productTypeId, name: 'Thông số kỹ thuật', sortOrder: 1 },
        });
        const definitionMap = new Map<
          string,
          { id: string; dataType: 'TEXT' | 'NUMBER' | 'BOOLEAN' }
        >();
        const schema = specificationSchemas[type.slug as keyof typeof specificationSchemas];
        for (const [sortOrder, definition] of schema.entries()) {
          const record = await prisma.specificationDefinition.upsert({
            where: {
              groupId_key: { groupId: group.id, key: definition.key },
            },
            update: {
              label: definition.label,
              dataType: definition.dataType,
              unit: 'unit' in definition ? definition.unit : null,
              sortOrder: sortOrder + 1,
              isRequired: false,
              isFilterable: definition.isFilterable,
            },
            create: {
              groupId: group.id,
              key: definition.key,
              label: definition.label,
              dataType: definition.dataType,
              unit: 'unit' in definition ? definition.unit : null,
              sortOrder: sortOrder + 1,
              isRequired: false,
              isFilterable: definition.isFilterable,
            },
          });
          definitionMap.set(definition.key, {
            id: record.id,
            dataType: definition.dataType,
          });
        }
        specificationDefinitionIds.set(type.slug, definitionMap);
      }

      let warehouse = await prisma.warehouse.findFirst({
        where: { name: 'Kho kiểm thử staging' },
      });
      if (!warehouse) {
        warehouse = await prisma.warehouse.create({
          data: { name: 'Kho kiểm thử staging' },
        });
      }

      const publishedAt = new Date();
      for (const [index, item] of products.entries()) {
        const brandId = brandIds.get(item.brand);
        const categoryId = categoryIds.get(item.category);
        const productTypeId = productTypeIds.get(item.type);
        if (!brandId || !categoryId || !productTypeId) {
          throw new Error('Missing taxonomy for seeded product ' + item.slug);
        }

        const product = await prisma.product.upsert({
          where: { slug: item.slug },
          update: {
            name: item.name,
            status: 'PUBLISHED',
            description: item.name + '. ' + item.summary + ' Đây là sản phẩm dữ liệu kiểm thử trên môi trường staging PNTECH.',
            shortDescription: item.summary,
            brandId,
            productTypeId,
            publishedAt,
            deletedAt: null,
          },
          create: {
            slug: item.slug,
            name: item.name,
            status: 'PUBLISHED',
            description: item.name + '. ' + item.summary + ' Đây là sản phẩm dữ liệu kiểm thử trên môi trường staging PNTECH.',
            shortDescription: item.summary,
            brandId,
            productTypeId,
            publishedAt,
          },
        });

        await prisma.productCategory.upsert({
          where: {
            productId_categoryId: {
              productId: product.id,
              categoryId,
            },
          },
          update: {},
          create: { productId: product.id, categoryId },
        });

        const sku = 'VNX-STG-' + item.slug.replace(/^stg-/, '').toUpperCase();
        const isContactPrice = item.price === null || item.price === 0;
        const price = isContactPrice ? null : item.price;
        const inventoryMode =
          isContactPrice || index % 3 === 0
            ? 'ORDER_ON_REQUEST'
            : 'TRACKED';
        const variant = await prisma.productVariant.upsert({
          where: { sku },
          update: {
            productId: product.id,
            isDefault: true,
            pricingMode: isContactPrice ? 'CONTACT' : 'FIXED',
            price,
            condition: 'NEW',
            status: 'ACTIVE',
            inventoryMode,
            deletedAt: null,
          },
          create: {
            productId: product.id,
            sku,
            isDefault: true,
            pricingMode: isContactPrice ? 'CONTACT' : 'FIXED',
            price,
            condition: 'NEW',
            status: 'ACTIVE',
            inventoryMode,
          },
        });

        const definitions = specificationDefinitionIds.get(item.type)!;
        for (const [key, value] of Object.entries(productSpecifications[item.slug] ?? {})) {
          const definition = definitions.get(key);
          if (!definition) {
            throw new Error('Missing specification definition ' + item.type + '.' + key);
          }
          const specificationValue =
            definition.dataType === 'NUMBER'
              ? { valueNumber: Number(value), valueText: null, valueBoolean: null }
              : definition.dataType === 'BOOLEAN'
                ? { valueBoolean: Boolean(value), valueText: null, valueNumber: null }
                : { valueText: String(value), valueNumber: null, valueBoolean: null };
          await prisma.variantSpecification.upsert({
            where: {
              variantId_specificationDefinitionId: {
                variantId: variant.id,
                specificationDefinitionId: definition.id,
              },
            },
            update: specificationValue,
            create: {
              variantId: variant.id,
              specificationDefinitionId: definition.id,
              ...specificationValue,
            },
          });
        }

        if (inventoryMode === 'TRACKED') {
          await prisma.inventory.upsert({
            where: {
              variantId_warehouseId: {
                variantId: variant.id,
                warehouseId: warehouse.id,
              },
            },
            update: { quantity: item.stock, reservedQuantity: 0 },
            create: {
              variantId: variant.id,
              warehouseId: warehouse.id,
              quantity: item.stock,
              reservedQuantity: 0,
            },
          });
        }
      }

      console.log('- Seeded ' + products.length + ' published test products.');
      console.log(
        '- Seeded ' +
          brands.length +
          ' brands, ' +
          categories.length +
          ' categories and ' +
          productTypes.length +
          ' product types.',
      );
    } else {
      console.log(
        'Skipped staging catalog; set SEED_TEST_CATALOG=true to add test products.',
      );
    }

    console.log('- Roles: ADMIN, CUSTOMER');
    if (seedAdminEmail) console.log(`- Seeded administrator: ${seedAdminEmail}`);
    console.log('Seeding completed successfully.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
