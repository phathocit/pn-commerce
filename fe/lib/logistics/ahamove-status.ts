const mainStatusLabels: Record<string, string> = {
  IDLE: "Đơn hẹn giờ",
  ASSIGNING: "Đang tìm tài xế",
  ACCEPTED: "Đã có tài xế",
  "IN PROCESS": "Đang vận chuyển",
  COMPLETED: "Tài xế đã hoàn tất hành trình",
  CANCELLED: "Đơn giao bị hủy",
};

const subStatusLabels: Record<string, string> = {
  BOARDED: "Tài xế đang đến điểm lấy",
  ARRIVED: "Tài xế đã đến điểm lấy",
  COMPLETING: "Tài xế sắp đến điểm giao",
  IN_RETURN: "Đang hoàn hàng về người gửi",
  RETURNED: "Đã hoàn hàng về người gửi",
};

export function ahamoveMainStatusLabel(status?: string | null) {
  if (!status) return "Chưa có trạng thái";
  return mainStatusLabels[status.toUpperCase()] ?? status;
}

export function ahamoveSubStatusLabel(status?: string | null) {
  if (!status) return null;
  return subStatusLabels[status.toUpperCase()] ?? status;
}

export function ahamoveDeliveryStatusLabel(status?: string | null) {
  if (!status) return null;
  const normalized = status.toUpperCase();
  if (normalized === "COMPLETED") return "Giao thành công";
  if (normalized === "FAILED") return "Giao thất bại";
  return status;
}

const failureReasonLabels: Record<string, string> = {
  supplier_receipient_doesnt_pickup_phone: "Người nhận không nghe điện thoại",
  supplier_unable_to_contact_receipient: "Tài xế không liên hệ được người nhận",
  supplier_receipient_refuse_to_receive: "Người nhận từ chối nhận hàng",
  supplier_wrong_address: "Địa chỉ giao hàng không chính xác",
};

export function ahamoveFailureReasonLabel(reason?: string | null) {
  if (!reason) return null;
  return failureReasonLabels[reason.trim().toLowerCase()] ?? reason.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}
