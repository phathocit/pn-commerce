export function isValidVietnamesePhone(value: string) {
  const normalized = value.trim().replace(/[\s().-]/g, "");
  return /^(?:0[1-9]\d{8}|\+?84[1-9]\d{8})$/.test(normalized);
}
