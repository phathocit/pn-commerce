export const consultationServices = [
  {
    slug: "thi-cong-mang",
    label: "Thi công mạng",
    description:
      "Khảo sát, thiết kế và thi công mạng LAN/WAN, Wi-Fi cho văn phòng, nhà xưởng và nhiều chi nhánh.",
    details: [
      "Khảo sát mặt bằng, số lượng người dùng và thiết bị kết nối.",
      "Tư vấn sơ đồ LAN/WAN, vùng phủ Wi-Fi và phương án đi dây.",
      "Xem xét thiết bị mạng, tủ rack và khả năng mở rộng hệ thống.",
      "Thống nhất phạm vi thi công, tiến độ và kế hoạch bàn giao.",
    ],
  },
  {
    slug: "luu-tru-du-lieu",
    label: "Lưu trữ dữ liệu",
    description:
      "Tư vấn máy chủ, NAS và giải pháp sao lưu để dữ liệu doanh nghiệp được lưu trữ an toàn, dễ khôi phục.",
    details: [
      "Đánh giá dung lượng hiện tại, tốc độ tăng dữ liệu và nhóm người dùng.",
      "Tư vấn máy chủ hoặc NAS theo ứng dụng và mức độ sẵn sàng cần thiết.",
      "Xây dựng phương án sao lưu, phân quyền truy cập và lưu bản dự phòng.",
      "Làm rõ quy trình khôi phục dữ liệu khi thiết bị hoặc hệ thống gặp sự cố.",
    ],
  },
  {
    slug: "bao-mat-he-thong",
    label: "Bảo mật hệ thống",
    description:
      "Đánh giá và tư vấn bảo vệ mạng, thiết bị đầu cuối và dữ liệu trước các rủi ro an ninh.",
    details: [
      "Rà soát hạ tầng mạng, thiết bị đầu cuối và cách người dùng truy cập.",
      "Xác định các vùng mạng và dữ liệu cần ưu tiên bảo vệ.",
      "Đề xuất giải pháp firewall, kiểm soát truy cập và bảo vệ thiết bị.",
      "Thống nhất phạm vi triển khai, bàn giao và hướng dẫn vận hành cơ bản.",
    ],
  },
  {
    slug: "chu-ky-so-token",
    label: "Chữ ký số Token",
    description:
      "Tư vấn đăng ký mới, gia hạn và lựa chọn chữ ký số Token phù hợp cho kê khai thuế, hải quan, bảo hiểm và giao dịch điện tử.",
    details: [
      "Xác định nhu cầu đăng ký mới, gia hạn hoặc thay đổi thông tin chứng thư.",
      "Làm rõ các nghiệp vụ cần sử dụng như thuế, hải quan hoặc bảo hiểm.",
      "Tư vấn lựa chọn gói dịch vụ và chuẩn bị thông tin đăng ký.",
      "Hướng dẫn các bước nhận, cài đặt và sử dụng chữ ký số Token.",
    ],
  },
  {
    slug: "hoa-don-dien-tu",
    label: "Hóa đơn điện tử",
    description:
      "Tư vấn giải pháp hóa đơn điện tử, khởi tạo và triển khai theo nhu cầu nghiệp vụ của doanh nghiệp.",
    details: [
      "Tìm hiểu quy trình phát hành, số lượng hóa đơn và phần mềm đang sử dụng.",
      "Tư vấn phương án khởi tạo mẫu và luồng nghiệp vụ phù hợp.",
      "Làm rõ nhu cầu kết nối, phân quyền người dùng và quản lý dữ liệu.",
      "Hướng dẫn triển khai và các bước vận hành ban đầu cho nhân sự.",
    ],
  },
  {
    slug: "camera-an-ninh",
    label: "Camera an ninh",
    description:
      "Tư vấn và triển khai hệ thống camera giám sát phù hợp với văn phòng, cửa hàng và nhà xưởng.",
    details: [
      "Xác định khu vực cần quan sát, điều kiện ánh sáng và vị trí lắp đặt.",
      "Tư vấn loại camera, góc quan sát và phương án kết nối phù hợp.",
      "Tính toán nhu cầu lưu trữ theo số camera và thời gian lưu mong muốn.",
      "Trao đổi cách xem tại chỗ hoặc từ xa và phương án bàn giao sử dụng.",
    ],
  },
] as const;

export type ConsultationServiceSlug =
  (typeof consultationServices)[number]["slug"];

export function getConsultationService(slug?: string) {
  return consultationServices.find((service) => service.slug === slug);
}
