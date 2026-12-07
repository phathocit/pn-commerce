# Hướng dẫn agent cho dự án PNTECH

## Bối cảnh và nguồn thông tin

- Đây là ứng dụng hiện có: `fe/` là Next.js, `be/` là NestJS/Prisma. Đọc tài liệu và mã liên quan trước khi thay đổi; không giả định các tính năng đã hoàn thiện.
- Dùng `docs/SOURCE_HANDOVER_CURRENT.md` làm điểm bắt đầu cho cấu hình local, lưu ý các ghi chú cập nhật và giới hạn migration trong cùng tài liệu. Đối chiếu mã và cấu hình khi tài liệu cũ mâu thuẫn; cập nhật tài liệu khi xác nhận được thực tế.
- Trong `fe/`, tuân thủ thêm `fe/AGENTS.md`, bao gồm đọc tài liệu Next.js cài trong dự án trước khi viết code.
- `be/migrate_data_to_db/AGENT-IMPORT.md` là hướng dẫn cho một đợt import cụ thể, không phải lệnh tự động áp dụng cho mọi nhiệm vụ. Không chạy import chỉ vì tài liệu tồn tại.

## Thực hiện và bảo vệ dữ liệu

- Tự thực hiện các thay đổi và kiểm tra an toàn trong phạm vi người dùng giao; trình bày các quyết định sản phẩm hoặc thay đổi phạm vi khi cần. Không deploy production nếu chưa được yêu cầu và cho phép.
- Kiểm tra target và trạng thái dữ liệu trước migration, seed hoặc import. Không reset, xóa volume, ghi đè cấu hình hiện có hoặc xóa dữ liệu người dùng khi chưa có quyền rõ ràng. Migration legacy đã thay đổi checksum chỉ dành cho database PNTECH mới, tách biệt; xem tài liệu bàn giao trước khi thao tác.
- Khi dọn repository, kiểm tra tham chiếu và mục đích của file; bảo toàn dữ liệu, migration, manifest và tài liệu lịch sử cho đến khi xác định được cách xử lý phù hợp.
- Không công khai secret hoặc cấu hình dịch vụ thật. Kiểm tra tích hợp ngoài và môi trường đích trước khi sử dụng.

## Kiểm tra và bàn giao

- Chọn kiểm tra phù hợp với thay đổi; ghi chính xác kết quả và giới hạn, không khẳng định đã kiểm thử khi chưa chạy. Khi đánh giá, nêu bằng chứng, tác động và hướng xử lý; cùng người dùng ưu tiên nâng cấp.
- Cập nhật `docs/SOURCE_HANDOVER_CURRENT.md` khi thay đổi cách chạy hoặc bàn giao kỹ thuật có giá trị lâu dài; tránh tạo thêm tài liệu trạng thái trùng lặp.
