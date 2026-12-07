# Prompt triển khai import dữ liệu thật

Đọc toàn bộ gói catalog-real-data trước khi thực hiện. Mục tiêu: DB mới có migration tái tạo được và nhập 464 Product DRAFT từ draft-products.json. Bỏ dữ liệu catalog test, không sao chép DB demo.

1. Kiểm tra target DATABASE_URL đã trỏ DB sạch riêng. Không reset/xóa DB cũ hoặc MinIO. Nếu DB mới chưa có cấu trúc, hoàn thiện migration baseline từ schema hiện tại, bổ sung FK Option↔Specification và triển khai bằng migrate deploy. Kiểm tra replay trên DB tạm mới, không dùng db push thay migration.
2. Viết importer chạy dry-run mặc định, apply bằng cờ rõ ràng. Đọc payload tối thiểu name/slug/status. sourceStt/WP ID/sourceUrl là manifest ngoài DTO, không gửi bừa vào Prisma/API. Ghi manifest liên kết STT → Product ID.
3. Import idempotent theo slug: nếu slug đã tồn tại và không có manifest xác nhận cùng nguồn, báo conflict; không overwrite. Nếu đã được importer tạo trước đó, skip. Chạy lại không thêm dòng trùng.
4. Chặn STT 1–2. Giữ tên và slug nguyên bản. Không tạo Variant, giá, tồn kho, image hoặc spec giả. Nếu API không cho lưu DRAFT không có Variant, sửa đúng contract Draft của Catalog; không tạo dữ liệu giả để lách validation.
5. Category/ProductType/Brand trong mapping là đề xuất. Có thể tạo ProductType và Category nội bộ sau khi đối chiếu cấu trúc thực tế; không đăng ký URL category WordPress giả. Không tự gán 18 Brand chưa rõ. Chỉ gán đề xuất sau khi kiểm tra tên và IDs phù hợp; lưu các dòng còn chờ trong manifest.
6. Dùng service hiện có hoặc đăng nhập Admin thật nếu gọi API. Tuyệt đối không thêm token dummy/bypass guard. Không publish hàng loạt, không đẩy Draft vào sitemap.
7. Kiểm tra hợp lý: số nhập=464, hai dòng bị chặn có lý do, chạy lại không tạo thêm Product, kiểm 3 dòng đại diện sau reload, Public API/sitemap không lộ DRAFT. Không chạy lại toàn bộ Catalog test.
8. Báo cáo ngắn: DB target đã che credentials, migration và SHA, số created/skipped/conflict, manifest, các trường thiếu để hoàn thiện sản phẩm. Phân biệt rõ đã import với mới dry-run. Không push/deploy production.
