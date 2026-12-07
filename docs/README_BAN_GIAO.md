# Gói bàn giao source PNTECH

**Phiên bản source ứng dụng:** commit `1313707075b6c765387b22e9c9aeb1b3bdcad124`

**Beta:** https://tmdt.vnxtech.vn

**Repo Git:** https://github.com/phathocit/pn-commerce

Thư mục snapshot được tạo từ source ứng dụng tại commit trên, không chứa `.git`, file môi trường, database dump, `node_modules` hoặc build cache. Hướng dẫn bàn giao trong `docs/` được bổ sung sau snapshot và cũng đã được đưa vào GitHub. Muốn tiếp tục lịch sử Git, cần cấp quyền repo và clone repository.

## Bắt đầu đọc từ đâu

1. `docs/HUONG_DAN_SU_DUNG_PNTECH.md` — hướng dẫn khách hàng và các thao tác chính trong Admin.
2. `docs/SOURCE_HANDOVER_CURRENT.md` — kiến trúc, cài đặt, cấu hình, database và triển khai.
3. `deploy/README.md` — cấu hình Docker/Nginx và ghi chú vận hành máy chủ.

`SOURCE_HANDOVER_CURRENT.md` là tài liệu trạng thái kỹ thuật hiện hành. Tên miền và các tích hợp bên ngoài vẫn được theo dõi riêng trong `docs/note/REBRAND-PNTECH-STATUS.md`.

## Thành phần

- `fe/`: website khách hàng và giao diện quản trị Next.js.
- `be/`: API NestJS, Prisma, xử lý xác thực, sản phẩm, đơn hàng, chat và tích hợp.
- `docker-compose.yml`: cấu hình stack Docker đầy đủ.
- `docker-compose.local.yml`: PostgreSQL, Redis và MinIO cho phát triển local; FE/BE chạy bằng dev terminal.
- `deploy/`: cấu hình Nginx, log và ghi chú deploy.
- `docs/`: hướng dẫn, audit và dữ liệu tham khảo của dự án.

## Trạng thái bàn giao

- Source ứng dụng trong snapshot là commit `1313707`; README và hướng dẫn bàn giao đã được bổ sung lên `main` và `dev`.
- Beta đã được build và triển khai từ commit này; FE/BE build thành công, BE healthy, trang chủ và API health trả `200`.
- Một URL redirect mẫu trên beta đã được xác nhận trả `302` đúng URL lọc.
- Chưa xác nhận triển khai commit này lên production. Không dùng image beta trên production vì origin/canonical/sitemap và mã redirect được cấu hình theo môi trường.

## An toàn khi nhận source

- Không chia sẻ file `.env`, khóa API, mật khẩu, token, dữ liệu khách hàng hoặc database dump trong cùng thư mục bàn giao.
- Cấp thông tin đăng nhập riêng qua password manager hoặc kênh bảo mật do công ty quản lý.
- Dùng beta và dữ liệu thử cho thao tác đặt đơn; không thực hiện thanh toán thật khi chưa được cho phép.
- Trước khi nâng cấp production, xác nhận backup database/media, cấu hình tích hợp và quy trình rollback với người phụ trách.
