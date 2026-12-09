# Hướng dẫn sử dụng PNTECH

Tài liệu dành cho khách hàng và nhân viên quản trị. Tên mục hoặc nút có thể thay đổi theo phiên bản giao diện; khi khác với tài liệu, hãy theo nhãn đang hiển thị trên website. Các thao tác tạo đơn, thanh toán, thay đổi giá/tồn và cấu hình tích hợp cần thực hiện trên đúng môi trường được giao.

## Mục lục

- [Cách dùng tài liệu](#cách-dùng-tài-liệu)
- [Một số từ thường gặp](#một-số-từ-thường-gặp)
- [Dành cho khách hàng](#1-dành-cho-khách-hàng)
- [Dành cho admin](#2-dành-cho-admin)
- [Xử lý một số tình huống thường gặp](#3-xử-lý-một-số-tình-huống-thường-gặp)
- [Nguyên tắc bảo mật](#4-nguyên-tắc-bảo-mật)

### Cách dùng tài liệu

- Nếu bạn đang mua hàng, bắt đầu ở **Dành cho khách hàng**. Nếu bạn xử lý nội dung, đơn hoặc kho, bắt đầu ở **Dành cho admin**.
- Mỗi quy trình nên làm theo thứ tự từ trên xuống. Sau khi bấm **Lưu**, **Xác nhận** hoặc **Xuất bản**, đợi thông báo hoàn tất rồi kiểm tra lại kết quả trên màn hình.
- Nếu không nhìn thấy một nút, không cố tìm bằng cách sửa URL hoặc thao tác dữ liệu khác; có thể tài khoản của bạn chưa có quyền hoặc trạng thái hiện tại chưa cho phép thao tác đó.

### Một số từ thường gặp

| Từ | Nghĩa dễ hiểu |
| --- | --- |
| SKU | Mã nhận diện riêng của một phiên bản sản phẩm, ví dụ một mức dung lượng hoặc màu cụ thể. |
| Phiên bản | Một lựa chọn cụ thể của sản phẩm. Cùng tên sản phẩm có thể có nhiều phiên bản với giá và tồn kho khác nhau. |
| Slug | Phần chữ dùng trong đường dẫn sản phẩm/bài viết. Không tự đổi nếu chưa rõ ảnh hưởng tới liên kết cũ và tìm kiếm Google. |
| Có thể bán | Số lượng còn có thể bán sau khi trừ hàng đang được giữ cho đơn khác. |
| Hàng đặt theo yêu cầu | Phiên bản chưa có sẵn trong kho; nhân viên cần chuẩn bị/nhập hàng theo quy trình trước khi giao. |
| Giá liên hệ | Website chưa hiển thị giá mua ngay; khách cần gửi yêu cầu để nhân viên báo giá. |
| Voucher | Mã giảm giá đơn hàng có điều kiện và thời hạn sử dụng. |
| Flash sale | Chương trình giảm giá chỉ có hiệu lực trong một khung thời gian ngắn đã đặt trước. |
| Bản nháp | Nội dung đã lưu nhưng khách chưa nhìn thấy. |
| Xuất bản | Đưa sản phẩm hoặc bài viết lên website để khách có thể xem. |
| Báo giá vận chuyển | Phí dự kiến do hãng vận chuyển trả về theo địa chỉ và kích thước/khối lượng kiện. |
| API key / token | Mã bí mật để website kết nối với dịch vụ bên ngoài; phải giữ như mật khẩu. |
| Webhook | Địa chỉ nhận thông báo tự động từ dịch vụ như hãng giao hàng khi trạng thái thay đổi. Chỉ người phụ trách kỹ thuật cấu hình mục này. |
| Beta | Môi trường kiểm tra trước khi dùng chính thức. Chỉ tạo dữ liệu thử và không thanh toán bằng thông tin thật. |

## 1. Dành cho khách hàng

### 1.1. Tìm sản phẩm

1. Nhập tên sản phẩm, mã SKU hoặc từ khóa vào ô tìm kiếm trên thanh đầu trang.
2. Chọn một gợi ý để mở đúng sản phẩm, hoặc nhấn Enter để mở trang kết quả tìm kiếm.
3. Trong **Sản phẩm**, có thể kết hợp bộ lọc danh mục, loại sản phẩm, thương hiệu, khoảng giá và thông số.
4. Sau khi chọn bộ lọc, bấm **Xem sản phẩm** để áp dụng. Xóa từng điều kiện bằng dấu X cạnh bộ lọc hoặc dùng nút xóa bộ lọc nếu muốn bắt đầu lại.
5. Dùng **Sắp xếp** để thay đổi thứ tự sản phẩm. Trên mobile, chạm nút sắp xếp để mở danh sách lựa chọn; chạm lại hoặc chạm ra ngoài để đóng.
6. Nếu chưa thấy mặt hàng cần tìm, thử từ khóa ngắn hơn, SKU, thương hiệu hoặc bỏ bớt một điều kiện lọc.

**Kiểm tra kết quả:** xem số sản phẩm phù hợp và các thẻ sản phẩm bên phải/bên dưới bộ lọc. Nếu không có kết quả, xóa một bộ lọc rồi thử lại.

### 1.2. Xem sản phẩm, chọn phiên bản và so sánh

1. Mở thẻ sản phẩm bằng cách chọn tên/ảnh hoặc **Xem nhanh**. Chọn **Xem sản phẩm** trong cửa sổ xem nhanh để tới trang chi tiết.
2. Kiểm tra giá, tình trạng hàng và thông tin phiên bản. Nếu sản phẩm có nhiều phiên bản, chọn đúng phiên bản trước khi thêm vào giỏ hoặc mua ngay.
3. **Còn hàng** là số lượng có thể bán; số lượng trong giỏ cũng được tính khi hệ thống kiểm tra khả năng mua. Nếu vượt mức khả dụng, giảm số lượng hoặc kiểm tra lại giỏ.
4. Bấm biểu tượng trái tim để lưu yêu thích. Danh sách yêu thích có thể mở từ menu tài khoản.
5. Bấm **So sánh** trên thẻ sản phẩm hoặc nút **So sánh** trên thanh menu. Trong cửa sổ so sánh, chọn loại sản phẩm rồi tìm và thêm các sản phẩm cần đối chiếu.
6. Chọn phiên bản nếu sản phẩm có nhiều phiên bản; bảng sẽ so sánh thuộc tính của phiên bản đang chọn cùng giá hiển thị.
7. Các thuộc tính chưa chuẩn hóa có thể được đưa xuống cuối bảng và đánh dấu cảnh báo màu vàng. Hãy tự đối chiếu mô tả/nhãn gốc trước khi quyết định.
8. Dùng dấu X để bỏ một sản phẩm hoặc **Bỏ chọn tất cả** để làm lại; chọn quay lại danh sách nếu muốn thêm sản phẩm khác.

**Kiểm tra kết quả:** mỗi cột là một sản phẩm/phiên bản. Nếu một thông số có cảnh báo vàng, dữ liệu có thể khác đơn vị hoặc cách ghi; đừng kết luận sản phẩm mạnh/yếu hơn chỉ dựa vào chuỗi chữ đó.

### 1.3. Giỏ hàng

1. Mở **Giỏ hàng** trên thanh menu. Kiểm tra tên sản phẩm, phiên bản, số lượng và giá hiện tại.
2. Với bộ PC, các linh kiện được gom theo nhóm có thể thu gọn/mở rộng. Các dòng linh kiện vẫn được quản lý riêng trong đơn để theo dõi tồn kho và bảo hành.
3. Chọn các dòng muốn mua; dùng chọn tất cả nếu cần. Dòng chưa chọn không được tính vào đơn hiện tại.
4. Dùng nút cộng/trừ hoặc nhập số lượng theo giới hạn hệ thống. Nếu giỏ đã có số lượng của phiên bản đó, hệ thống kiểm tra tổng số lượng trong giỏ với lượng có thể bán và báo khi vượt tồn.
5. Có thể xóa một dòng hoặc bỏ chọn dòng đó rồi tiếp tục mua các mặt hàng khác.
6. Khi bấm tiếp tục đặt hàng, đọc hộp xác nhận rà soát số lượng, phiên bản và bộ PC trước khi tiếp tục. Bấm quay lại nếu cần sửa giỏ.

**Kiểm tra trước khi rời giỏ:** chỉ các dòng đã chọn sẽ được gửi sang thanh toán. Nếu số lượng/phiên bản không đúng, quay lại giỏ để sửa; hộp xác nhận không thay thế bước kiểm tra này.

### 1.4. Đặt hàng và thanh toán

1. Nhập tên người nhận, số điện thoại, email và địa chỉ giao hàng. Kiểm tra kỹ phường/xã, tỉnh/thành phố và thông tin liên hệ.
2. Chọn phương thức thanh toán đang được cung cấp trên trang. Nếu dùng VNPay, làm theo hướng dẫn chuyển sang cổng thanh toán; với COD, thanh toán khi nhận hàng theo quy định của đơn.
3. Nếu muốn xuất hóa đơn, chọn loại hóa đơn cá nhân hoặc doanh nghiệp và nhập thông tin đúng theo biểu mẫu. Kiểm tra tên, địa chỉ và mã số thuế trước khi đặt đơn.
4. Voucher bắt buộc đăng nhập. Mở phần chọn voucher, xem mức giảm, thời hạn, số lượt còn lại và điều kiện áp dụng rồi chọn **Dùng voucher**.
5. Điều kiện đơn tối thiểu được tính trên giá trị sản phẩm đủ điều kiện, không gồm phí giao hàng. Sản phẩm đang giảm giá chỉ được tính nếu voucher cho phép áp dụng cùng giảm giá. Nếu chưa đủ, trang hiển thị số tiền còn thiếu hoặc lý do voucher chưa áp dụng được.
6. Trước khi gửi đơn, xem lại danh sách sản phẩm, phiên bản, số lượng, địa chỉ, phí giao hàng, voucher và tổng tiền.
7. Bấm nút xác nhận. Trong hộp **Xác nhận đặt đơn**, kiểm tra lần cuối rồi mới bấm **Xác nhận đặt đơn**. Không bấm gửi nhiều lần nếu trang đang xử lý.
8. Nếu sản phẩm cần liên hệ báo giá hoặc hãng vận chuyển cần xác nhận phí, trang sẽ hướng dẫn gửi yêu cầu; chờ nhân viên xác nhận thông tin trước khi thanh toán/hoàn tất.

**Sau khi gửi đơn:** chờ trang thông báo kết quả. Ghi lại mã đơn hoặc mở **Xem đơn vừa mua**. Nếu trang bị đứng hoặc mất kết nối, kiểm tra lịch sử đơn/tra cứu đơn trước khi gửi lại để tránh tạo đơn trùng.

### 1.5. Tài khoản, địa chỉ và lịch sử đơn

1. Đăng ký bằng email hoặc đăng nhập bằng phương thức được hiển thị. Dùng **Quên mật khẩu** nếu không đăng nhập được; kiểm tra cả thư mục spam khi chờ email.
2. Mở **Tài khoản** để cập nhật hồ sơ, địa chỉ giao hàng và thiết lập bảo mật. Lưu lại sau khi sửa.
3. Trong tab **Đơn hàng**, dùng tìm kiếm và bộ lọc để tìm đơn. Mở một đơn để xem sản phẩm, phiên bản, trạng thái, thanh toán và vận chuyển.
4. Với đơn đủ điều kiện, nút **Mua lại** mở danh sách sản phẩm của đơn cũ. Kiểm tra kết quả và tình trạng còn bán trước khi thêm vào giỏ; giá/tồn được cập nhật theo hiện tại.
5. Khách đã đăng nhập có thể gửi đánh giá khi đơn/sản phẩm thỏa điều kiện hiển thị của hệ thống.
6. Khách vãng lai vào **Tra cứu đơn**, nhập mã đơn và email nhận xác nhận, yêu cầu mã xác minh, sau đó nhập mã 6 chữ số để xem đơn. Nếu đã đăng nhập khi mua, hãy xem đơn trong **Tài khoản → Đơn hàng**.

**Nếu quên mã đơn:** tìm email xác nhận đơn. Nếu email không đến, kiểm tra thư mục spam và dùng đúng email đã nhập khi đặt hàng.

### 1.6. Yêu thích, sản phẩm đã xem và tìm kiếm gần đây

- Mở yêu thích từ menu tài khoản để xem các mặt hàng đã lưu; có thể mở sản phẩm hoặc xóa khỏi danh sách.
- Danh sách so sánh mở bằng nút **So sánh** trên thanh menu; việc chuyển trang không làm mất danh sách đang so sánh.
- Thanh tìm kiếm có thể hiển thị các cụm tìm gần đây và sản phẩm đã xem để mở lại nhanh. Chọn một mục để tìm/mở lại sản phẩm.

### 1.7. Xây dựng PC

1. Vào **Xây dựng PC**. Chọn một nhóm nhu cầu hoặc khoảng giá để xem cấu hình mẫu có sẵn; có thể dùng **Tùy chỉnh** để sửa cấu hình hoặc **Mua ngay** nếu muốn mua nguyên mẫu.
2. Để tự lắp, mở **Xây dựng PC cho riêng bạn** và chọn linh kiện theo từng nhóm. Các nhóm cơ bản cần đủ để hệ thống cho phép mua hoặc gửi báo giá; phụ kiện và linh kiện nâng cấp là tùy chọn.
3. Mở **Xem gợi ý** để xem sản phẩm phù hợp cho nhóm linh kiện đang chọn. Chọn một sản phẩm/phiên bản rồi xác nhận.
4. Hệ thống kiểm tra tương thích cơ bản như socket CPU/mainboard, chuẩn RAM, kích thước và công suất. Đọc cảnh báo trước khi tiếp tục; xác nhận cảnh báo không thay thế việc kiểm tra cấu hình thực tế.
5. Có thể lưu tối đa ba bản nháp, mở lại để chỉnh sửa hoặc xuất PDF báo giá. PDF là thông tin cấu hình tại thời điểm xuất; kiểm tra lại giá và tình trạng trên website trước khi mua.
6. Khi đã đủ linh kiện, thêm cấu hình vào giỏ hoặc mua ngay. Nếu có linh kiện giá liên hệ, gửi yêu cầu báo giá theo biểu mẫu trên trang.

### 1.8. Chat và yêu cầu tư vấn

- Mở biểu tượng chat để gửi câu hỏi; khi đang xem sản phẩm, chọn **Tư vấn sản phẩm này** để đính kèm sản phẩm vào cuộc trò chuyện.
- Có thể gửi ảnh nếu giao diện hỗ trợ. Không gửi mật khẩu, mã OTP, số thẻ hoặc dữ liệu thanh toán nhạy cảm.
- Với yêu cầu tư vấn doanh nghiệp, điền biểu mẫu tư vấn và cung cấp nhu cầu, quy mô, thời gian dự kiến cùng thông tin liên hệ cần thiết.

## 2. Dành cho admin

### 2.1. Đăng nhập và điều hướng

1. Truy cập `/admin` trên môi trường do người quản lý cung cấp; đăng nhập bằng tài khoản được cấp quyền.
2. Dùng thanh bên để mở khu vực quản lý. Nếu menu đang thu gọn, mở menu hoặc dùng breadcrumb để biết mình đang ở mục nào.
3. Trong các màn hình danh sách, dùng ô tìm kiếm, bộ lọc và phân trang. Với danh sách dài, cuộn vùng danh sách; phần tiêu đề/tìm kiếm được giữ lại.
4. Dùng nút tải lại sau khi cần đồng bộ dữ liệu. Nếu không có quyền hoặc gặp lỗi tải, không lặp thao tác ghi dữ liệu; báo người quản lý.
5. Chỉ thao tác theo vai trò được cấp; thoát tài khoản trên máy dùng chung.

### 2.2. Danh mục, thương hiệu và loại sản phẩm

1. Mở **Danh mục & phân loại** trước khi tạo sản phẩm.
2. Tìm kiếm hoặc lọc danh sách, mở mục cần sửa, kiểm tra slug và trạng thái đang dùng.
3. Tạo danh mục/loại/thương hiệu mới khi chưa có dữ liệu tương ứng; lưu và kiểm tra lại trong danh sách.
4. Không tạo biến thể tên gần giống để né dữ liệu hiện có. Kiểm tra sản phẩm và bộ lọc đang dùng mục đó trước khi đổi tên, ẩn hoặc xóa.

### 2.3. Tạo và cập nhật sản phẩm

1. Mở **Sản phẩm**, tìm theo tên, slug hoặc thương hiệu để chắc chắn sản phẩm chưa tồn tại. Chọn **Thêm sản phẩm** để tạo mới hoặc mở dòng tương ứng để sửa.
2. Trong bước **Thông tin**, điền tên, slug, mô tả, danh mục, thương hiệu và loại sản phẩm phù hợp.
3. Trong **Hình ảnh**, tải ảnh đúng sản phẩm. Dùng chức năng chỉnh/cắt ảnh nếu cần; kiểm tra ảnh đại diện, thứ tự và mô tả ảnh trước khi lưu.
4. Trong **Tùy chọn & thông số**, khai báo các thuộc tính phân biệt phiên bản (ví dụ dung lượng/màu) và thông số kỹ thuật áp dụng cho sản phẩm.
5. Trong **Phiên bản**, tạo ít nhất một phiên bản mặc định. Mỗi phiên bản cần kiểm tra SKU, giá hoặc chế độ liên hệ, tình trạng mới/tân trang/đã qua sử dụng, chế độ tồn kho, trạng thái bán và thông số đóng gói.
6. Nếu quản lý tồn, kiểm tra giá trị tồn và đóng gói của từng SKU. Nếu hàng chỉ nhập theo yêu cầu, chọn đúng chế độ tồn tương ứng; không nhập số tồn giả.
7. Trong **SEO & xuất bản**, nhập tiêu đề/mô tả SEO nếu có, chọn bản nháp hoặc xuất bản. Nếu hệ thống báo thiếu dữ liệu/ảnh, xử lý các lỗi liệt kê rồi lưu lại.
8. Sau khi lưu, mở trang xem chi tiết admin và trang khách để rà soát tên, phiên bản, giá, ảnh, tồn và thông số.

**Kiểm tra trước khi xuất bản:** sản phẩm phải có phiên bản hợp lệ, giá/tình trạng đúng, ảnh đúng mặt hàng và danh mục chính xác. Nếu không chắc một trường có ý nghĩa gì, lưu bản nháp và hỏi người phụ trách thay vì đoán.

### 2.4. Kho và tồn khả dụng

1. Mở **Kho hàng** để xem tồn thực tế, hàng đang giữ cho đơn và số lượng có thể bán.
2. Khi kiểm tra khả năng đáp ứng đơn, dựa vào số lượng có thể bán thay vì chỉ nhìn tồn thực tế.
3. Với đơn đặt trước, chuẩn bị phần còn thiếu theo số lượng hệ thống chỉ ra; giữ ưu tiên hàng có sẵn và chỉ nhập thêm phần thiếu.
4. Nếu đơn bị hủy sau khi đã nhập/chuẩn bị hàng, kiểm tra trạng thái phân bổ trước khi bán lại. Không tự cộng tồn nếu hàng vẫn được đánh dấu giữ riêng hoặc chưa xác nhận đã về kho.
5. Thay đổi tồn phải có căn cứ kiểm kê/nhập xuất và theo đúng quy trình nội bộ.

### 2.5. Giảm giá, flash sale và voucher

1. Mở **Khuyến mãi**. Tab **Giảm giá sản phẩm** có danh sách theo phiên bản và các đợt giảm giá hàng loạt; tab **Voucher** quản lý mã áp dụng ở checkout.
2. Với giảm giá riêng, tìm sản phẩm/SKU, chọn đúng phiên bản, loại giảm (phần trăm hoặc số tiền), thời gian bắt đầu/kết thúc và trạng thái. Kiểm tra giá sau giảm.
3. Với đợt giảm giá hàng loạt, tạo đợt, chọn sản phẩm/phiên bản và xác nhận phạm vi trước khi lưu. Mở **Xem phiên bản** để kiểm tra danh sách đã chọn.
4. Với flash sale, kiểm tra khung ngày/giờ và các phiên bản được áp dụng. Tránh tạo các khung giờ chồng nhau trên cùng SKU nếu chính sách bán hàng không cho phép.
5. Với voucher, đặt mã theo quy tắc đang hiển thị (tiền tố `XTECH` được hệ thống cố định nếu form có trường này), tên, mức giảm, giá trị sản phẩm đủ điều kiện tối thiểu, mức giảm tối đa, thời hạn, giới hạn lượt và phạm vi.
6. Chọn có/không cho áp dụng cùng sản phẩm đang giảm giá. Khi tắt, sản phẩm giảm giá không được tính vào tập hàng đủ điều kiện của voucher; phí vận chuyển không tính vào ngưỡng tối thiểu.
7. Kiểm tra tổng thể bằng một giỏ mẫu trên môi trường thử nghiệm; xác nhận mã, thời gian, điều kiện và mức giảm trước khi bật voucher/chiến dịch thật.
8. Dùng **Ngừng** để tắt khuyến mãi; kiểm tra trạng thái sau khi cập nhật.

**Kiểm tra kết quả:** mở lại dòng vừa tạo để xác nhận đúng SKU, giá gốc, mức giảm, thời gian và trạng thái. Với voucher, thử áp dụng trên giỏ thử nghiệm trước khi thông báo mã cho khách.

### 2.6. Cấu hình PC mẫu

1. Mở **Cấu hình PC**. Tìm kiếm theo tên, lọc theo nhóm hoặc các bộ lọc linh kiện để xác nhận cấu hình chưa tồn tại.
2. Tạo/quản lý nhóm cấu hình trước. Đặt tên nhóm dễ hiểu, trạng thái hiển thị và các mức giá nếu nhóm cần phân loại theo ngân sách.
3. Chọn **Tạo cấu hình mới**; chọn một thẻ nhóm. Nếu nhóm có mức giá cụ thể, chọn mức đó để tự điền khoảng min/max; các nhóm khác có thể dùng mức giá hoặc để trống theo nghiệp vụ.
4. Nhập tên cấu hình, mô tả ngắn nếu cần, ảnh đại diện và chọn linh kiện đúng loại/phiên bản. Dùng tìm kiếm và bộ lọc trong danh sách linh kiện; xác nhận sản phẩm đã chọn trước khi lưu.
5. Điền tên hiển thị gọn cho linh kiện nếu form có trường này. Dùng tên dễ hiểu với khách, không thay tên sản phẩm gốc.
6. Kiểm tra tính tương thích, giá hiện tại và khoảng giá của cấu hình. Lưu nháp để rà soát; chỉ chuyển hiển thị khi ảnh, linh kiện và giá đúng.
7. Mở trang khách, chọn đúng nhóm và kiểm tra mẫu PC, thông tin linh kiện, ảnh, carousel và thao tác **Tùy chỉnh/Mua ngay**.

**Kiểm tra trước khi hiển thị:** mở từng linh kiện từ trang khách để chắc rằng sản phẩm còn kinh doanh và phiên bản/giá đang dùng là phiên bản mong muốn.

### 2.7. Đơn hàng và chuẩn bị hàng

1. Mở **Đơn hàng**; tìm theo mã đơn/email/khách hoặc lọc theo trạng thái, phương thức thanh toán, hãng vận chuyển và thời gian.
2. Mở đơn để kiểm tra người nhận, địa chỉ, dòng hàng, phiên bản/SKU, số lượng, thanh toán, ghi chú và lịch sử xử lý.
3. Trạng thái thường gặp: **Chờ xác nhận → Đã xác nhận → Đang giao → Hoàn tất**; đơn có thể chuyển **Đã hủy** theo quy trình được phép.
4. Trước khi xác nhận, kiểm tra hàng có sẵn và hàng đặt theo yêu cầu. Với hàng thiếu, dùng thao tác chuẩn bị hàng; hệ thống ưu tiên giữ hàng có sẵn và chỉ yêu cầu nhập phần còn thiếu.
5. Với bộ PC, xác nhận đơn không cần nhập kích thước kiện đã lắp. Sau đó vào phần thông số kiện ở khu vực vận chuyển, nhập chiều dài, rộng, cao và khối lượng của cả bộ PC sau lắp rồi lưu.
6. Với sản phẩm đơn lẻ, nếu hãng báo thiếu dữ liệu đóng gói, dùng thao tác bổ sung thông số gắn với sản phẩm để cập nhật thông số SKU và tính lại phí.
7. Chọn **Chọn hãng/địa chỉ** để rà soát địa chỉ khách hoặc chọn hãng phù hợp với báo giá. Nếu báo giá không có, đọc phản hồi của hãng; không đánh dấu đã chọn khi hệ thống chưa ghi nhận.
8. Chỉ tạo vận đơn/bắt đầu giao sau khi hàng, địa chỉ, kiện hàng, phí và hãng đã được kiểm tra. Đối chiếu mã vận đơn và cước hãng ghi nhận sau khi tạo.
9. Khi hủy đơn, đọc cảnh báo về tồn kho, thanh toán và vận đơn; nhập lý do nếu được yêu cầu. Đơn VNPay đã thu tiền có thể cần hoàn tiền trước khi hủy.
10. Dùng chức năng in thông tin đơn để in/xuất bản giấy. Kiểm tra bản xem trước, số trang, đầu trang/cuối trang và danh sách mặt hàng trước khi in.

**Trước khi đóng xử lý:** xác nhận trạng thái đơn và vận đơn đã đổi như mong muốn, hàng đã được phân bổ đúng, và thông tin gửi khách (nếu có) đã được ghi nhận.

### 2.8. Bài viết và nội dung

1. Mở **Bài viết & phân loại** để chuẩn bị danh mục bài viết và tag; sau đó mở **Bài viết** để tạo hoặc chỉnh sửa nội dung.
2. Điền tiêu đề, slug, nội dung, ảnh đại diện, chủ đề và trạng thái. Dùng trình chỉnh ảnh nếu cần căn/cắt ảnh tải lên.
3. Trước khi xuất bản, kiểm tra nội dung, đường dẫn, ảnh và các liên kết tới sản phẩm. Nếu hệ thống báo thiếu ảnh hoặc trường bắt buộc, bổ sung theo thông báo.
4. Với bài viết liên quan sản phẩm, kiểm tra liên kết chính/phụ ở sản phẩm tương ứng và mở trang khách để rà soát hiển thị.

5. Trong tab **FAQ & chính sách**, tạo nguồn trả lời cho Chat AI: chọn FAQ hoặc chính sách, nhóm nội dung, nhập tiêu đề, nội dung đã được PNTECH xác nhận và từ khóa giúp tìm kiếm. FAQ có thể thêm câu hỏi khách thường đặt.
6. Lưu **Bản nháp** khi nội dung chưa được duyệt. Chỉ chọn **Đã xuất bản** khi câu trả lời đã chính xác và được phép dùng làm nguồn Chat AI; trạng thái này hiện chưa tự kết nối nội dung vào chatbot.
7. Dùng **Lưu trữ** để ngừng dùng một nguồn mà vẫn giữ lại bản ghi. Không đưa thông tin riêng tư của khách, mật khẩu, mã OTP hay dữ liệu thanh toán vào nội dung FAQ/chính sách.

### 2.9. Đánh giá, khách hàng, tư vấn và hội thoại

- **Đánh giá sản phẩm:** lọc/tìm đánh giá, mở nội dung để xem sản phẩm và người gửi; xử lý hiển thị theo quy trình nội bộ. Chỉ đánh giá đủ điều kiện từ đơn hàng mới được xem là đánh giá mua hàng xác thực.
- **Khách hàng & tài khoản:** tra cứu tài khoản và hồ sơ; chỉ xem/sửa dữ liệu cần thiết cho công việc được giao.
- **Yêu cầu tư vấn:** mở yêu cầu, xem nội dung/liên hệ, cập nhật trạng thái và ghi nhận người phụ trách/kết quả theo quy trình đội ngũ.
- **Hội thoại:** chọn cuộc trò chuyện trong danh sách, đọc lịch sử và trả lời trong đúng luồng. Sản phẩm được ghim trong cuộc trò chuyện giúp nhận diện khách đang hỏi mặt hàng nào.
- Không gửi thông tin nội bộ, mật khẩu hoặc dữ liệu thanh toán qua nội dung trả lời khách.

### 2.10. Vận chuyển và cấu hình hệ thống

1. Mở **Vận chuyển** để theo dõi vận đơn và trạng thái đồng bộ. Mở chi tiết đơn để xử lý địa chỉ, đóng gói hoặc giao lại theo quyền được cấp.
2. Các tích hợp GHN/Ahamove/Vietmap và thanh toán được cấu hình trong **Cấu hình hệ thống**. Chỉ người phụ trách tích hợp mới thay đổi thông tin kết nối.
3. Trước khi lưu cấu hình, dùng **Kiểm tra kết nối** nếu có. Bảo đảm đang dùng đúng thông tin sandbox hoặc production và callback/webhook đúng môi trường.
4. Khi thay API key/token, dùng kênh bảo mật nội bộ; không chụp màn hình hoặc ghi bí mật vào tài liệu. Nếu giao diện để trống trường key đã lưu, hiểu theo hướng dẫn trên màn hình trước khi lưu để tránh ghi đè ngoài ý muốn.
5. **Nhật ký hoạt động** dùng để truy vết thao tác; lọc theo người dùng, thời gian hoặc loại hành động nếu cần điều tra.

## 3. Xử lý một số tình huống thường gặp

| Tình huống | Cách xử lý |
| --- | --- |
| Không thấy sản phẩm sau khi lọc | Bấm **Xem sản phẩm**, bỏ bớt điều kiện, kiểm tra danh mục/loại/thương hiệu và thử từ khóa khác. |
| Không thêm được vào giỏ | Chọn phiên bản; kiểm tra tình trạng, số lượng hiện có trong giỏ và lượng có thể bán. Nếu sản phẩm báo liên hệ, dùng số điện thoại hoặc yêu cầu báo giá được hiển thị. |
| Voucher không áp dụng | Kiểm tra đăng nhập, thời hạn, số lượt, phạm vi SKU và giá trị hàng đủ điều kiện. Hàng giảm giá không được tính nếu voucher không cho áp dụng đồng thời. |
| Không tra cứu được đơn khách | Kiểm tra chính xác mã đơn và email nhận xác nhận; gửi lại mã xác minh và nhập mã mới nhất. Đơn đã đăng nhập xem trong lịch sử tài khoản. |
| Báo thiếu thông số vận chuyển | Mở chi tiết đơn, xác định đó là SKU đơn lẻ hay kiện PC đã lắp, bổ sung đúng thông số theo đối tượng rồi tính lại phí. |
| Thao tác quay lâu hoặc báo lỗi | Không gửi lặp các thao tác tạo đơn/đổi trạng thái; tải lại danh sách và kiểm tra kết quả đã ghi nhận trước khi thử lại. Ghi lại môi trường, thời điểm, URL và thông báo lỗi. |

## 4. Nguyên tắc bảo mật

- Không chia sẻ tài khoản; dùng mật khẩu riêng và đăng xuất khi rời máy dùng chung.
- Không ghi mật khẩu, API key, cookie, token, mã OTP hoặc dữ liệu thanh toán vào tài liệu, chat công khai hay ảnh chụp.
- Chỉ người được phân quyền mới thay đổi giá, tồn, đơn hàng hoặc cấu hình tích hợp.
- Không xóa dữ liệu, backup hoặc Docker volume khi chưa có bản sao lưu và xác nhận người phụ trách.
- Khi gửi ảnh báo lỗi, che email, điện thoại, địa chỉ và thông tin cá nhân của khách.
- Trên beta/staging chỉ dùng dữ liệu và phương thức thanh toán thử nghiệm; không nhập dữ liệu thanh toán thật.
