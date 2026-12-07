# Đánh giá ban đầu web PNTECH — 25/11/2026

## Phạm vi và giới hạn

Kiểm tra trên source và môi trường local hiện có, không phải kiểm thử chấp nhận hay kiểm toán bảo mật toàn diện. Database có 0 sản phẩm, 0 đơn hàng và 1 tài khoản; không seed, import hoặc tạo đơn. Chưa kiểm tra thanh toán, vận chuyển, email, Google, phân quyền theo nhiều vai trò hoặc các luồng quản trị đầy đủ trên dữ liệu thực tế. Không suy diễn kết quả local sang production.

## Kết quả đã kiểm tra

- PostgreSQL và Redis healthy; MinIO chạy. API gốc, catalog products, categories trả HTTP 200. Không đăng nhập, API quản trị đơn hàng, sản phẩm và tài khoản trả 401; đây là kiểm tra mẫu, chưa chứng minh toàn bộ phân quyền.
- Đăng nhập API bằng cấu hình tài khoản local, truy vấn profile, danh sách sản phẩm, đơn hàng và khách hàng quản trị thành công (HTTP 200); không lưu credential hoặc token vào báo cáo. Đây là kiểm tra đọc với tài khoản admin, chưa bao phủ các vai trò hay thao tác ghi.
- Các trang chủ, sản phẩm, bài viết, giỏ hàng, thanh toán, tra cứu đơn, lắp ráp PC, giới thiệu, robots và sitemap trả HTTP 200. Trang chủ và trang sản phẩm được xem bằng trình duyệt; danh mục rỗng phù hợp với trạng thái database. Trên viewport 390px, trang chủ không tràn ngang theo phép đo DOM; chưa đánh giá đầy đủ responsive/accessibility.
- Frontend `node --test scripts/*.test.mjs`: 9/9 test đạt. Backend `npm test -- --runInBand`: 26/43 suite đạt, 17 thất bại; 181 test đạt, 21 thất bại; có suite không chạy được. Đây là kết quả test, không đồng nghĩa 21 lỗi sản phẩm.
- Frontend `pnpm exec eslint .`: thất bại với 16 lỗi, 5 cảnh báo. Ví dụ `fe/app/admin/orders/[id]/page.tsx:263` và `fe/features/auth/components/auth-modal.tsx:41` vi phạm `react-hooks/set-state-in-effect`. Chưa chạy build production hay đo hiệu năng.
- `npm audit --omit=dev` theo npm lockfile: frontend 1 advisory package moderate (Next.js); backend 3 mục high trong chuỗi Prisma/config/effect. Advisory là dấu hiệu cần phân tích đường sử dụng, không tự động chứng minh khai thác được trong sản phẩm.

## Phát hiện và ưu tiên

1. **High — chưa đủ cơ sở xác nhận luồng mua hàng và đơn hàng an toàn.** Không có sản phẩm và đơn trong database, trong khi test backend về xác nhận phí giao hàng và vận chuyển thủ công thất bại (`be/src/modules/order/order-shipping-confirmation.spec.ts:145`, `be/src/modules/order/order-manual-shipment.spec.ts:60`). Một số lỗi có thể do fixture/mock cũ; chưa xác nhận lỗi runtime. Tạo môi trường và dữ liệu thử tách biệt, kiểm tra giá, tồn kho, phí vận chuyển, thanh toán, đồng thời điều tra từng test. Độ phức tạp L; phụ thuộc quyết định dữ liệu mẫu và sandbox các nhà cung cấp.
2. **High — độ tin cậy bộ kiểm thử backend thấp.** 17 suite thất bại: ví dụ test xác thực không load được dependency ESM `file-type` (`be/src/modules/auth/auth.service.ts:27`), một số test Nest thiếu provider, test cũ gọi phương thức không còn tồn tại (`be/src/modules/product/product-price-sort.spec.ts:17`). Khôi phục cấu hình test, fixture và kiểm tra hành vi thực; ưu tiên auth, đơn hàng, tồn kho. Độ phức tạp L; cần phân loại lỗi test và lỗi nghiệp vụ.
3. **Medium — dependency có cảnh báo bảo mật.** `fe/package.json` đang dùng Next.js 16.4.4; audit chỉ ra các advisory moderate và gợi ý 16.4.6. Backend audit báo chuỗi `prisma` → `@prisma/config` → `effect` high. Kiểm tra advisory, ảnh hưởng và bản sửa tương thích trước nâng cấp; không dùng `npm audit fix --force` mù quáng vì đề xuất đổi major Prisma. Độ phức tạp M; phụ thuộc kiểm tra tương thích và các cách build.
4. **Medium — lint frontend không sạch.** 16 lỗi và 5 cảnh báo làm giảm khả năng dùng lint làm kiểm tra trước khi tích hợp; không phải mọi lỗi lint đều là lỗi runtime. Phân nhóm, sửa theo từng module và chạy lại kiểm tra. Độ phức tạp M.
5. **Medium — nội dung thương hiệu chưa thống nhất.** Trang hiển thị tên PNTECH nhưng header dùng `/vnx-logo.svg` (`fe/components/shared/site-header.tsx:585`) và banner có logo VNXTECH (`fe/components/shared/hero-slider.tsx:36`). Tài liệu rebrand xác nhận chờ logo và quyết định domain (`docs/note/REBRAND-PNTECH-STATUS.md`). Xác nhận tên/nhận diện, tài sản, domain và nội dung cần giữ trước khi sửa. Độ phức tạp M; phụ thuộc quyết định người dùng.
6. **Medium — Google Sign-In chưa hoạt động trong cấu hình local đã kiểm tra.** Console trình duyệt báo client ID không được tìm thấy khi mở đăng nhập; chưa kiểm tra cấu hình production. Cấu hình client/origin đúng hoặc thể hiện rõ khi tích hợp chưa sẵn sàng. Độ phức tạp S–M; phụ thuộc tài khoản Google và origin đã đăng ký.
7. **Medium — migration lịch sử có checksum khác.** `docs/SOURCE_HANDOVER_CURRENT.md` phần Database và migration và `docs/note/REBRAND-PNTECH-STATUS.md` ghi rõ chỉ dùng migration đã sửa cho database PNTECH mới tách biệt. Áp dụng vào database cũ có thể gây xung đột lịch sử. Chuẩn bị phương án forward migration/reconciliation và backup đã kiểm chứng trước cutover. Độ phức tạp L; phụ thuộc kiểm tra database đích.

## Lộ trình đề xuất

1. Ổn định kiểm thử và bảo mật: phân loại 17 suite, xác minh advisory và chọn bản nâng cấp tương thích.
2. Tạo dữ liệu thử trong database tách biệt; kiểm tra catalog, đăng nhập, giỏ, checkout, đồng thời tồn kho, quản lý đơn và phân quyền; dùng sandbox hoặc giả lập cho dịch vụ ngoài.
3. Cùng người dùng duyệt thương hiệu, nội dung, luồng và ưu tiên nâng cấp; kiểm tra giao diện trên thiết bị và accessibility, đo hiệu năng trong bản build production.
4. Rà soát tài liệu, script và dữ liệu cũ theo tham chiếu; lập danh sách cụ thể trước khi xóa. Chuẩn bị phương án triển khai và rollback sau khi hoàn tất kiểm tra và được phép.
