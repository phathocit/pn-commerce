---
description: "Quy tắc tiêu chuẩn để Fetch Data, Call API và Tối ưu SEO cho dự án Next.js (App Router)"
---

# Quy tắc Fetch Data và Call API (Next.js App Router)

Để tối ưu hiệu năng và SEO tốt nhất cho dự án này (`vnxtech-web-source`), bạn PHẢI tuân thủ các quy tắc sau khi thực hiện lấy dữ liệu (Fetch Data) và tương tác API:

## 1. Ưu tiên tuyệt đối Server Components (Tối ưu SEO & Tốc độ)
*   **Quy tắc:** Tất cả việc lấy dữ liệu ĐỌC (GET) mặc định phải được thực hiện trên Server (bên trong `page.tsx`, `layout.tsx` - không có `"use client"`).
*   **Tại sao:** Google bot sẽ đọc được HTML có sẵn nội dung ngay lập tức. User nhận được trang siêu nhanh vì mọi thứ đã xử lý xong ở server.
*   **Cách làm:** Sử dụng `async/await fetch()` trực tiếp trong component. Tận dụng `fetch` mặc định của Next.js để có cache tự động (`force-cache`, `revalidate`).

## 2. Dùng Client Components ("use client") một cách tối thiểu
*   **Quy tắc:** Chỉ đặt `"use client"` cho những component ở mức **"lá" (leaf component)** - tức là các component cực nhỏ đòi hỏi tương tác người dùng (như Nút bấm, Form, Modal, Slider ảnh).
*   **Tại sao:** Để giữ phần lớn page render ở server, giảm dung lượng JavaScript gửi xuống trình duyệt.
*   **Ví dụ đúng:** Tách phần Slider ảnh ra thành `product-gallery.tsx` có `"use client"`. Còn `page.tsx` bọc bên ngoài vẫn là Server Component.

## 3. Quản lý thay đổi dữ liệu (Mutations) bằng Server Actions
*   **Quy tắc:** Thay vì tạo các API Route (`app/api/...`) truyền thống để xử lý form submit, hãy dùng **Server Actions**.
*   **Tại sao:** Viết code ngắn gọn hơn, bảo mật hơn, có thể hoạt động ngay cả khi JavaScript trên trình duyệt chưa load xong (Progressive Enhancement), dễ dàng tái xác thực cache (revalidate paths).

## 4. Tối ưu thẻ Meta và SEO (generateMetadata)
*   **Quy tắc:** Bất kỳ trang động (dynamic page) nào như `app/[slug]/page.tsx` đều PHẢI có hàm `generateMetadata()`.
*   **Tại sao:** Để mỗi sản phẩm/bài viết có title, description, open graph và canonical link riêng biệt.
*   **Thực hành:** Ngoài Metadata, nên chèn thêm JSON-LD (`type="application/ld+json"`) cho Schema Markup (đã áp dụng ở Product Page) để Google hiểu rõ trang sản phẩm.

## 5. Tối ưu Hình Ảnh và Link
*   **Quy tắc:** Bắt buộc sử dụng `<Image />` từ `next/image` thay vì thẻ `<img>` thường. Sử dụng `<Link />` từ `next/link` thay vì `<a>`.
*   **Tại sao:** Tự động nén ảnh, lazy-loading ảnh, giảm CLS (Cumulative Layout Shift) và cho phép chuyển trang mượt mà không tải lại toàn bộ tài nguyên.
