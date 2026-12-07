export function confirmAdminModalClose(onClose: () => void) {
  if (window.confirm("Bạn có chắc muốn đóng không? Các thay đổi chưa lưu sẽ bị mất.")) onClose();
}
