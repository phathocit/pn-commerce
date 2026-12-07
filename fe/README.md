# PNTECH Web

Frontend thương mại điện tử được chuyển từ UI mockup sang dự án Next.js production.

## Stack

- Next.js App Router, React, TypeScript
- Tailwind CSS, shadcn-compatible primitives, Lucide Icons
- NestJS API qua `/api/v1`
- Prisma/PostgreSQL ở backend (không đặt logic giá hoặc tồn kho ở frontend)

## Chạy dự án

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Mặc định frontend chạy tại `http://localhost:3000`, backend tại `http://localhost:8000/api/v1`. Xem `docs/SOURCE_HANDOVER_CURRENT.md` ở thư mục gốc để thiết lập đầy đủ môi trường local.

## Route hiện có

- `/`: Trang chủ
- `/san-pham`: Danh sách sản phẩm, bộ lọc, sắp xếp và phân trang mock
- `/dang-nhap`: UI đăng nhập sẵn sàng nối API xác thực
- `/gio-hang`: Empty state giỏ hàng sẵn sàng nối API đơn hàng
- `/robots.txt` và `/sitemap.xml`: nền tảng SEO kỹ thuật

Header dùng logo thật PNTECH, giữ đủ CTA đăng nhập/sản phẩm/giỏ hàng. Nút Back to top xuất hiện sau khi cuộn 480px.

## Kết nối NestJS

Lớp gọi API nằm trong `lib/api`. Khi API thật sẵn sàng, thay dữ liệu mock trong `app/san-pham/product-catalog.tsx` bằng dữ liệu trả về từ `getProducts`. Backend phải là nguồn dữ liệu tin cậy cho giá, tồn kho, khuyến mãi và tổng tiền đơn hàng.
