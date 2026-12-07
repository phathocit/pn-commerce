"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, LoaderCircle, Mail, MapPin, Phone, ShieldCheck, Tag, X } from "lucide-react";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { useCartStore } from "@/store/use-cart-store";
import { createOrder, getAvailableCoupons, getCheckoutShippingFee, getConfirmationEmailStatus, getVnpayAvailability, previewCoupon, type AvailableCoupon, type CouponPreview, type CreatedOrder } from "@/lib/api/orders";
import { authApi } from "@/features/auth/api/auth.api";
import { ApiError } from "@/lib/http/api-error";
import { Breadcrumb } from "@/components/shared/breadcrumb";
import { PublicPageSkeleton } from "@/components/shared/route-skeletons";
import { AddressAutocomplete, type AddressOption } from "@/features/addresses/components/address-autocomplete";
import { customerAddressApi } from "@/features/addresses/api/customer-address.api";
import type { CustomerAddress } from "@/features/addresses/types/customer-address.type";
import { normalizeAddressName } from "@/features/addresses/utils/address-name";
import { createUuid } from "@/lib/utils/uuid";
import { browserApi } from "@/lib/http/browser-api";
import { isValidVietnamesePhone } from "@/lib/validation/vietnamese-phone";

const checkoutBreadcrumb = [
  { label: "Trang chủ", href: "/" },
  { label: "Giỏ hàng", href: "/gio-hang/" },
  { label: "Thanh toán" },
];

function money(value: number) {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
}

async function readAddressList<T>(path: string): Promise<T[]> {
  const auth = useAuthStore.getState();
  return browserApi<T[]>(path, {
    skipAuth: true,
    cache: "no-store",
    headers: auth.status === "authenticated" && auth.accessToken
      ? { Authorization: `Bearer ${auth.accessToken}` }
      : {},
  });
}

type CheckoutField = "receiverName" | "receiverPhone" | "receiverEmail" | "addressDetail" | "provinceCode" | "wardCode";

function validateCheckoutField(field: CheckoutField, value: string) {
  const trimmed = value.trim();
  if (field === "receiverName") {
    if (!trimmed) return "Vui lòng nhập họ và tên người nhận.";
    if (trimmed.length < 2 || trimmed.length > 120) return "Họ tên cần từ 2 đến 120 ký tự.";
    if (!/^[\p{L}\p{M}][\p{L}\p{M}\s.'’\-]*$/u.test(trimmed)) return "Họ tên chỉ nên gồm chữ cái, khoảng trắng, dấu chấm hoặc dấu gạch nối.";
  }
  if (field === "receiverPhone") {
    if (!trimmed) return "Vui lòng nhập số điện thoại người nhận.";
    if (!isValidVietnamesePhone(trimmed)) return "Nhập số điện thoại Việt Nam hợp lệ, ví dụ 0912345678 hoặc +84912345678.";
  }
  if (field === "receiverEmail") {
    if (!trimmed) return "Vui lòng nhập email nhận xác nhận đơn hàng.";
    if (trimmed.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return "Địa chỉ email chưa đúng định dạng.";
  }
  if (field === "addressDetail") {
    if (!trimmed) return "Vui lòng nhập địa chỉ cụ thể.";
    if (trimmed.length < 3 || trimmed.length > 250 || !/[\p{L}\p{N}]/u.test(trimmed)) return "Địa chỉ cần từ 3 đến 250 ký tự và có chữ hoặc số.";
  }
  if (field === "provinceCode" && !trimmed) return "Vui lòng chọn tỉnh/thành phố từ danh sách.";
  if (field === "wardCode" && !trimmed) return "Vui lòng chọn phường/xã từ danh sách.";
  return "";
}

export function CheckoutForm() {
  const authStatus = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const { items, hydrated, verifiedItems, isVerifying, refreshCart, removeItem } = useCartStore();
  const [provinces, setProvinces] = useState<AddressOption[]>([]);
  const [wards, setWards] = useState<AddressOption[]>([]);
  const [districts, setDistricts] = useState<AddressOption[]>([]);
  const [addressFormat, setAddressFormat] = useState<"CURRENT" | "LEGACY">("CURRENT");
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([]);
  const [savedAddressesLoading, setSavedAddressesLoading] = useState(true);
  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState("");
  const [provincesLoading, setProvincesLoading] = useState(true);
  const [wardsLoading, setWardsLoading] = useState(false);
  const [provinceError, setProvinceError] = useState("");
  const [wardError, setWardError] = useState("");
  const [provinceCode, setProvinceCode] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [districtCode, setDistrictCode] = useState("");
  const [receiverName, setReceiverName] = useState<string | null>(null);
  const [receiverPhone, setReceiverPhone] = useState<string | null>(null);
  const [receiverEmail, setReceiverEmail] = useState<string | null>(null);
  const [invoiceRequested, setInvoiceRequested] = useState(false);
  const [invoiceUsesShippingInfo, setInvoiceUsesShippingInfo] = useState(true);
  const [buyerType, setBuyerType] = useState<"PERSONAL" | "BUSINESS">("PERSONAL");
  const [invoiceName, setInvoiceName] = useState("");
  const [invoiceTaxCode, setInvoiceTaxCode] = useState("");
  const [invoiceAddress, setInvoiceAddress] = useState("");
  const [invoiceEmail, setInvoiceEmail] = useState("");
  const [invoiceRepresentative, setInvoiceRepresentative] = useState("");
  const [invoiceConfirmed, setInvoiceConfirmed] = useState(false);
  const [invoiceError, setInvoiceError] = useState("");
  const [accountPhone, setAccountPhone] = useState<string | null>(user?.phone ?? null);
  const [addressDetail, setAddressDetail] = useState("");
  const [shippingFeeLookup, setShippingFeeLookup] = useState<{ key: string; fee: number | null; error?: string } | null>(null);
  const [note, setNote] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<CouponPreview | null>(null);
  const [couponError, setCouponError] = useState("");
  const [couponApplying, setCouponApplying] = useState(false);
  const [couponPickerOpen, setCouponPickerOpen] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState<AvailableCoupon[]>([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [couponsLoadError, setCouponsLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CheckoutField, string>>>({});
  const [touchedFields, setTouchedFields] = useState<Partial<Record<CheckoutField, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrder | null>(null);
  const [confirmationEmailStatus, setConfirmationEmailStatus] = useState<string | null>(null);
  const [cartReady, setCartReady] = useState(false);
  const [vnpayEnabled, setVnpayEnabled] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "VNPAY">("COD");
  const [shippingRequestDialog, setShippingRequestDialog] = useState(false);
  const [orderReviewDialog, setOrderReviewDialog] = useState(false);
  const [phoneConfirmed, setPhoneConfirmed] = useState(false);
  const manualShippingRequest = useRef(false);
  const orderConfirmed = useRef(false);
  const checkoutFormRef = useRef<HTMLFormElement>(null);
  const idempotencyKey = useRef("");

  useEffect(() => {
    if (!createdOrder || authStatus !== "authenticated") return;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const checkStatus = async () => {
      try {
        const email = await getConfirmationEmailStatus(createdOrder.id);
        if (!active) return;
        setConfirmationEmailStatus(email.status);
        if (email.status !== "SENT" && email.status !== "FAILED" && attempts < 12) {
          attempts += 1;
          timer = setTimeout(checkStatus, 1500);
        }
      } catch {
        if (!active) return;
        if (attempts < 4) {
          attempts += 1;
          timer = setTimeout(checkStatus, 2000);
        }
      }
    };
    void checkStatus();
    return () => { active = false; clearTimeout(timer); };
  }, [authStatus, createdOrder]);
  const wardRequestId = useRef(0);
  const addressTouched = useRef(false);
  const savedAddressPrefilled = useRef(false);

  function touchAndValidate(field: CheckoutField, value: string) {
    setTouchedFields((current) => ({ ...current, [field]: true }));
    setFieldErrors((current) => ({ ...current, [field]: validateCheckoutField(field, value) }));
  }

  function validateAfterTouch(field: CheckoutField, value: string) {
    if (touchedFields[field]) setFieldErrors((current) => ({ ...current, [field]: validateCheckoutField(field, value) }));
  }

  function clearFieldErrors(...fields: CheckoutField[]) {
    setFieldErrors((current) => {
      const next = { ...current };
      fields.forEach((field) => { delete next[field]; });
      return next;
    });
  }

  function fieldInputClass(field: CheckoutField) {
    return `mt-1.5 h-11 w-full rounded-[2px] border px-3 font-normal outline-none focus:ring-2 ${fieldErrors[field] ? "border-red-400 focus:border-red-500 focus:ring-red-100" : "border-slate-300 focus:border-vnx-primary focus:ring-[#dce8ce]"}`;
  }

  const loadWards = useCallback((code: string, selectedWardCode = "", selectedWardName = "", format: "CURRENT" | "LEGACY" = addressFormat, selectedDistrictCode = "", selectedDistrictName = "") => {
    const requestId = ++wardRequestId.current;
    setWards([]);
    setDistricts([]);
    setWardCode("");
    setDistrictCode("");
    setWardError("");
    if (!code) {
      setWardsLoading(false);
      return;
    }
    setWardsLoading(true);
    const path = format === "LEGACY" ? `/logistics/addresses/provinces/${encodeURIComponent(code)}/districts` : `/logistics/addresses/provinces/${encodeURIComponent(code)}/wards`;
    readAddressList<AddressOption>(path)
      .then(async (data) => {
        if (wardRequestId.current !== requestId) return;
        if (format === "LEGACY") {
          setDistricts(data);
          const district = data.find((item) => item.id === selectedDistrictCode)
            ?? data.find((item) => selectedDistrictName && normalizeAddressName(item.name) === normalizeAddressName(selectedDistrictName));
          if (!district) return;
          setDistrictCode(district.id);
          const wardList = await readAddressList<AddressOption>(`/logistics/addresses/districts/${encodeURIComponent(district.id)}/wards`);
          if (wardRequestId.current !== requestId) return;
          setWards(wardList);
          const selectedWard = wardList.find((ward) => ward.id === selectedWardCode)
            ?? wardList.find((ward) => selectedWardName && normalizeAddressName(ward.name) === normalizeAddressName(selectedWardName));
          if (selectedWard) setWardCode(selectedWard.id);
        } else {
          setWards(data);
          const selectedWard = data.find((ward) => ward.id === selectedWardCode)
            ?? data.find((ward) => selectedWardName && normalizeAddressName(ward.name) === normalizeAddressName(selectedWardName));
          if (selectedWard) setWardCode(selectedWard.id);
        }
      })
      .catch((error: Error) => { if (wardRequestId.current === requestId) setWardError(error.message); })
      .finally(() => { if (wardRequestId.current === requestId) setWardsLoading(false); });
  }, [addressFormat]);

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    const raw = sessionStorage.getItem("checkout-login-draft");
    if (!raw) return;
    try {
      const draft = JSON.parse(raw) as Record<string, string | boolean>;
      setReceiverName(typeof draft.receiverName === "string" ? draft.receiverName : null);
      setReceiverPhone(typeof draft.receiverPhone === "string" ? draft.receiverPhone : null);
      setReceiverEmail(typeof draft.receiverEmail === "string" ? draft.receiverEmail : null);
      setAddressFormat(draft.addressFormat === "LEGACY" ? "LEGACY" : "CURRENT");
      setAddressDetail(typeof draft.addressDetail === "string" ? draft.addressDetail : "");
      setProvinceCode(typeof draft.provinceCode === "string" ? draft.provinceCode : "");
      setDistrictCode(typeof draft.districtCode === "string" ? draft.districtCode : "");
      setNote(typeof draft.note === "string" ? draft.note : "");
      setInvoiceRequested(draft.invoiceRequested === true);
      setInvoiceUsesShippingInfo(draft.invoiceUsesShippingInfo !== false);
      setBuyerType(draft.buyerType === "BUSINESS" ? "BUSINESS" : "PERSONAL");
      setInvoiceName(typeof draft.invoiceName === "string" ? draft.invoiceName : "");
      setInvoiceTaxCode(typeof draft.invoiceTaxCode === "string" ? draft.invoiceTaxCode : "");
      setInvoiceAddress(typeof draft.invoiceAddress === "string" ? draft.invoiceAddress : "");
      setInvoiceEmail(typeof draft.invoiceEmail === "string" ? draft.invoiceEmail : "");
      setInvoiceRepresentative(typeof draft.invoiceRepresentative === "string" ? draft.invoiceRepresentative : "");
      addressTouched.current = true;
      savedAddressPrefilled.current = true;
      const format = draft.addressFormat === "LEGACY" ? "LEGACY" : "CURRENT";
      loadWards(typeof draft.provinceCode === "string" ? draft.provinceCode : "", typeof draft.wardCode === "string" ? draft.wardCode : "", "", format, typeof draft.districtCode === "string" ? draft.districtCode : "");
    } catch {
      // Ignore an invalid local checkout draft.
    } finally {
      sessionStorage.removeItem("checkout-login-draft");
    }
  }, [authStatus, loadWards]);

  function applySavedAddress(address: CustomerAddress) {
    addressTouched.current = true;
    savedAddressPrefilled.current = true;
    setSelectedSavedAddressId(address.id);
    setAddressFormat(address.addressFormat);
    setReceiverName(address.receiverName);
    setReceiverPhone(address.receiverPhone);
    setAddressDetail(address.addressDetail);
    clearFieldErrors("receiverName", "receiverPhone", "addressDetail", "provinceCode", "wardCode");
    setProvinceCode(address.provinceCode);
    setDistrictCode(address.districtCode ?? "");
    loadWards(address.provinceCode, address.wardCode, address.wardName, address.addressFormat, address.districtCode ?? "", address.districtName ?? "");
  }

  function useCustomAddress() {
    addressTouched.current = true;
    savedAddressPrefilled.current = true;
    setSelectedSavedAddressId("");
    setAddressFormat("CURRENT");
    setReceiverName(null);
    setReceiverPhone(null);
    setProvinceCode("");
    setDistrictCode("");
    setAddressDetail("");
    setTouchedFields((current) => ({ ...current, receiverName: false, receiverPhone: false, addressDetail: false, provinceCode: false, wardCode: false }));
    clearFieldErrors("receiverName", "receiverPhone", "addressDetail", "provinceCode", "wardCode");
    loadWards("");
  }

  function changeAddressFormat(format: "CURRENT" | "LEGACY") {
    if (format === addressFormat) return;
    setProvincesLoading(true);
    setAddressFormat(format);
    setProvinceCode(""); setDistrictCode(""); setWardCode("");
    setDistricts([]); setWards([]);
    loadWards("");
  }

  useEffect(() => {
    let active = true;
    readAddressList<AddressOption>(`/logistics/addresses/provinces?format=${addressFormat}`)
      .then((data) => { if (active) { setProvinces(data); setProvinceError(""); } })
      .catch((error: Error) => { if (active) setProvinceError(error.message); })
      .finally(() => { if (active) setProvincesLoading(false); });
    return () => { active = false; };
  }, [addressFormat]);

  useEffect(() => {
    getVnpayAvailability().then(({ enabled }) => setVnpayEnabled(enabled)).catch(() => setVnpayEnabled(false));
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated" || user?.phone) return;
    let active = true;
    authApi.getProfile()
      .then((profile) => { if (active) setAccountPhone(profile.phone); })
      .catch(() => { /* Keep checkout usable if the optional profile lookup is temporarily unavailable. */ });
    return () => { active = false; };
  }, [authStatus, user?.phone]);

  useEffect(() => {
    if (!hydrated || cartReady) return;
    refreshCart().finally(() => setCartReady(true));
  }, [hydrated, cartReady, refreshCart]);

  useEffect(() => {
    if (!user) {
      return;
    }
    if (savedAddressPrefilled.current) return;
    let active = true;
    customerAddressApi.list().then((savedAddresses) => {
      if (!active) return;
      setSavedAddresses(savedAddresses);
      savedAddressPrefilled.current = true;
      if (addressTouched.current) return;
      const preferred = savedAddresses.find((address) => address.isDefault);
      if (!preferred) return;
      setSelectedSavedAddressId(preferred.id);
      setReceiverName(preferred.receiverName);
      setReceiverPhone(preferred.receiverPhone);
      setAddressDetail(preferred.addressDetail);
      setProvinceCode(preferred.provinceCode);
      setAddressFormat(preferred.addressFormat);
      setDistrictCode(preferred.districtCode ?? "");
      loadWards(preferred.provinceCode, preferred.wardCode, preferred.wardName, preferred.addressFormat, preferred.districtCode ?? "", preferred.districtName ?? "");
    }).catch(() => {
      // Sổ địa chỉ không khả dụng không chặn khách tự nhập địa chỉ giao hàng.
    }).finally(() => { if (active) setSavedAddressesLoading(false); });
    return () => { active = false; };
  }, [user, loadWards]);

  function selectProvince(code: string) {
    addressTouched.current = true;
    setSelectedSavedAddressId("");
    setProvinceCode(code);
    setDistrictCode("");
    if (code) clearFieldErrors("provinceCode");
    else if (touchedFields.provinceCode) setFieldErrors((current) => ({ ...current, provinceCode: validateCheckoutField("provinceCode", code) }));
    if (touchedFields.wardCode) setFieldErrors((current) => ({ ...current, wardCode: validateCheckoutField("wardCode", "") }));
    loadWards(code);
  }

  function selectDistrict(code: string) {
    setDistrictCode(code); setWardCode(""); setWards([]);
    const requestId = ++wardRequestId.current;
    if (!code) return;
    setWardsLoading(true);
    readAddressList<AddressOption>(`/logistics/addresses/districts/${encodeURIComponent(code)}/wards`)
      .then((data) => { if (wardRequestId.current === requestId) setWards(data); })
      .catch((error: Error) => { if (wardRequestId.current === requestId) setWardError(error.message); })
      .finally(() => { if (wardRequestId.current === requestId) setWardsLoading(false); });
  }

  const checkoutItems = useMemo(
    () => items.filter((item) => {
      const verified = verifiedItems[item.product.variantId];
      return item.selected !== false && verified?.purchasable && verified.price !== null && verified.price > 0;
    }),
    [items, verifiedItems],
  );
  const total = checkoutItems.reduce((sum, item) => {
    const price = verifiedItems[item.product.variantId]?.price ?? 0;
    return sum + price * item.quantity;
  }, 0);
  const vatTotal = checkoutItems.reduce((sum, item) => {
    const verified = verifiedItems[item.product.variantId];
    return sum + Math.round((verified?.price ?? 0) * item.quantity * (verified?.vatRate ?? 0) / 100);
  }, 0);
  const couponCartKey = checkoutItems.map((item) => `${item.product.variantId}:${item.quantity}:${verifiedItems[item.product.variantId]?.price ?? 0}`).join("|");
  useEffect(() => { setAppliedCoupon(null); setCouponCode(""); setCouponError(""); }, [couponCartKey]);
  const shippingFeeKey = `${addressFormat}:${provinceCode}`;
  const shippingFeeReady = Boolean(provinceCode) && shippingFeeLookup?.key === shippingFeeKey;
  const fallbackShippingFee = shippingFeeReady ? shippingFeeLookup.fee : null;
  const shippingFeeLoading = Boolean(provinceCode) && !shippingFeeReady;
  const shippingFeeError = shippingFeeReady ? shippingFeeLookup.error ?? "" : "";
  const canRequestShippingCall = shippingFeeReady && !shippingFeeError && fallbackShippingFee === null;
  const defaultReceiverPhone = user?.phone?.trim() || accountPhone?.trim() || "";

  async function openCouponPicker() {
    setCouponPickerOpen(true);
    setCouponsLoading(true);
    setCouponsLoadError("");
    try {
      const coupons = await getAvailableCoupons({ items: checkoutItems.map((item) => ({ variantId: item.product.variantId, quantity: item.quantity, expectedUnitPrice: verifiedItems[item.product.variantId]!.price! })) });
      setAvailableCoupons(coupons);
    } catch (error) {
      setCouponsLoadError(error instanceof Error ? error.message : "Không tải được danh sách voucher.");
    } finally { setCouponsLoading(false); }
  }

  async function applyCoupon(code: string) {
    setCouponError("");
    setAppliedCoupon(null);
    setCouponApplying(true);
    try {
      const result = await previewCoupon({ code, items: checkoutItems.map((item) => ({ variantId: item.product.variantId, quantity: item.quantity, expectedUnitPrice: verifiedItems[item.product.variantId]!.price! })) });
      setAppliedCoupon(result);
      setCouponCode(result.code);
      setCouponPickerOpen(false);
    } catch (error) {
      const coupon = availableCoupons.find((item) => item.code === code);
      setCouponError(error instanceof ApiError && error.code === "COUPON_MIN_ORDER_AMOUNT" && coupon?.amountNeeded
        ? `Cần mua thêm ${money(coupon.amountNeeded)} sản phẩm đủ điều kiện để áp dụng voucher ${code}.`
        : error instanceof ApiError && error.code.startsWith("COUPON_")
          ? `Voucher ${code} hiện không đủ điều kiện áp dụng. ${error.message}`
          : error instanceof Error ? error.message : "Không áp dụng được voucher.");
    } finally { setCouponApplying(false); }
  }

  function saveCheckoutDraftForLogin() {
    sessionStorage.setItem("checkout-login-draft", JSON.stringify({ receiverName, receiverPhone, receiverEmail, addressFormat, provinceCode, districtCode, wardCode, addressDetail, note, invoiceRequested, invoiceUsesShippingInfo, buyerType, invoiceName, invoiceTaxCode, invoiceAddress, invoiceEmail, invoiceRepresentative }));
  }
  useEffect(() => {
    let active = true;
    if (!provinceCode) return () => { active = false; };
    getCheckoutShippingFee(addressFormat, provinceCode)
      .then((result) => { if (active) setShippingFeeLookup({ key: `${addressFormat}:${provinceCode}`, fee: result?.fee ?? null }); })
      .catch((error: Error) => { if (active) setShippingFeeLookup({ key: `${addressFormat}:${provinceCode}`, fee: null, error: error.message || "Không tải được phí giao hàng." }); });
    return () => {
      active = false;
    };
  }, [addressFormat, provinceCode]);

  async function submitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const hasConfirmedOrder = orderConfirmed.current;
    orderConfirmed.current = false;
    setSubmitError("");
    setInvoiceError("");
    const nextFieldErrors: Partial<Record<CheckoutField, string>> = {
      receiverName: validateCheckoutField("receiverName", receiverName ?? user?.fullName ?? ""),
      receiverPhone: validateCheckoutField("receiverPhone", receiverPhone ?? defaultReceiverPhone),
      receiverEmail: validateCheckoutField("receiverEmail", receiverEmail ?? user?.email ?? ""),
      addressDetail: validateCheckoutField("addressDetail", addressDetail),
      provinceCode: validateCheckoutField("provinceCode", provinceCode),
      wardCode: validateCheckoutField("wardCode", wardCode),
    };
    setTouchedFields({ receiverName: true, receiverPhone: true, receiverEmail: true, addressDetail: true, provinceCode: true, wardCode: true });
    setFieldErrors(nextFieldErrors);
    if (Object.values(nextFieldErrors).some(Boolean)) {
      setSubmitError("Vui lòng kiểm tra và sửa các thông tin được đánh dấu trước khi đặt hàng.");
      return;
    }
    if (invoiceRequested) {
      const usesShippingInfo = buyerType === "PERSONAL" && invoiceUsesShippingInfo;
      const invoiceEmailValue = usesShippingInfo ? receiverEmail ?? user?.email ?? "" : invoiceEmail;
      if (!invoiceConfirmed) {
        setInvoiceError("Vui lòng xác nhận thông tin xuất hóa đơn trước khi đặt hàng.");
        return;
      }
      if ((!usesShippingInfo && invoiceName.trim().length < 2) || (!usesShippingInfo && invoiceAddress.trim().length < 3) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(invoiceEmailValue.trim())) {
        setInvoiceError("Vui lòng nhập đầy đủ tên người mua/công ty, địa chỉ và email nhận hóa đơn hợp lệ.");
        return;
      }
      if (buyerType === "BUSINESS" && !invoiceTaxCode.trim()) {
        setInvoiceError("Vui lòng nhập mã số thuế doanh nghiệp.");
        return;
      }
    }
    if (checkoutItems.length === 0) {
      setSubmitError("Không có sản phẩm nào hiện đủ điều kiện đặt hàng. Vui lòng quay lại giỏ hàng.");
      return;
    }
    if (!provinceCode || !wardCode || (addressFormat === "LEGACY" && !districtCode)) {
      setSubmitError("Hãy chọn đầy đủ tỉnh/thành phố, quận/huyện và phường/xã theo cấu trúc địa chỉ.");
      return;
    }
    const confirmedShippingRequest = manualShippingRequest.current;
    if (shippingFeeError) {
      setSubmitError("Chưa tải được phí giao hàng. Vui lòng thử chọn lại tỉnh/thành hoặc tải lại trang.");
      return;
    }
    if (fallbackShippingFee === null && !confirmedShippingRequest) {
      if (canRequestShippingCall) { setPhoneConfirmed(false); setShippingRequestDialog(true); return; }
      setSubmitError("Vui lòng chờ hệ thống tra phí giao hàng theo tỉnh/thành.");
      return;
    }
    if (confirmedShippingRequest && !canRequestShippingCall) {
      manualShippingRequest.current = false;
      setSubmitError("Phí giao hàng vừa thay đổi. Vui lòng kiểm tra lại trước khi đặt hàng.");
      return;
    }
    if (!hasConfirmedOrder) {
      setOrderReviewDialog(true);
      return;
    }
    manualShippingRequest.current = false;
    if (!idempotencyKey.current) idempotencyKey.current = createUuid();
    setSubmitting(true);
    try {
      const order = await createOrder({
        idempotencyKey: idempotencyKey.current,
        paymentMethod: confirmedShippingRequest ? "COD" : paymentMethod,
        ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        ...(confirmedShippingRequest ? { requiresShippingConfirmation: true } : {}),
        items: checkoutItems.map((item) => ({
          variantId: item.product.variantId,
          quantity: item.quantity,
          expectedUnitPrice: verifiedItems[item.product.variantId]!.price!,
          ...(item.pcBuild ? { pcBuild: item.pcBuild } : {}),
        })),
        receiverName: receiverName ?? user?.fullName ?? "",
        receiverPhone: receiverPhone ?? defaultReceiverPhone,
        receiverEmail: receiverEmail ?? user?.email ?? "",
        ...(invoiceRequested ? {
          invoice: {
            buyerType,
            usesShippingInfo: buyerType === "PERSONAL" && invoiceUsesShippingInfo,
            ...(!(buyerType === "PERSONAL" && invoiceUsesShippingInfo) ? {
              name: invoiceName.trim(),
              address: invoiceAddress.trim(),
              email: invoiceEmail.trim(),
            } : {}),
            ...(invoiceTaxCode.trim() ? { taxCode: invoiceTaxCode.trim() } : {}),
            ...(invoiceRepresentative.trim() ? { representative: invoiceRepresentative.trim() } : {}),
          },
        } : {}),
        shippingProvinceCode: provinceCode,
        shippingAddressFormat: addressFormat,
        ...(addressFormat === "LEGACY" ? { shippingDistrictCode: districtCode } : {}),
        shippingWardCode: wardCode,
        shippingAddressDetail: addressDetail,
        ...(!confirmedShippingRequest ? { shippingProvider: "MANUAL" as const, expectedShippingFee: fallbackShippingFee!, shippingServiceId: `FALLBACK:${addressFormat}:${provinceCode}` } : {}),
        note: note || undefined,
      });
      if (!confirmedShippingRequest && paymentMethod === "VNPAY") {
        if (!order.paymentUrl) throw new Error("Không tạo được liên kết thanh toán VNPay. Đơn hàng vẫn được giữ; vui lòng thử lại hoặc liên hệ hỗ trợ.");
        sessionStorage.setItem("vnpay_pending_variants", JSON.stringify(checkoutItems.map((item) => item.product.variantId)));
        window.location.assign(order.paymentUrl);
        return;
      }
      setCreatedOrder(order);
      checkoutItems.forEach((item) => removeItem(item.lineId));
    } catch (error) {
      if (error instanceof ApiError && error.code === "ORDER_PRICE_CHANGED") {
        await refreshCart();
        setSubmitError("Ưu đãi theo khung giờ đã kết thúc hoặc giá vừa thay đổi. Giỏ hàng đã được cập nhật theo giá hiện tại; vui lòng kiểm tra lại tổng tiền rồi xác nhận lần nữa.");
      } else if (error instanceof ApiError && error.code.startsWith("COUPON_")) {
        setAppliedCoupon(null);
        setCouponError(error.message);
      } else if (error instanceof ApiError && error.code === "PRODUCT_OUT_OF_STOCK") {
        await refreshCart();
        setSubmitError("Một sản phẩm vừa không còn đủ tồn kho. Giỏ hàng đã được làm mới, vui lòng kiểm tra lại.");
      } else {
        setSubmitError(error instanceof Error ? error.message : "Không thể tạo đơn hàng. Vui lòng thử lại.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (createdOrder) {
    return (
      <main className="min-h-[65vh] bg-slate-50 px-4 py-14">
        <div className="mx-auto mb-6 max-w-[1440px] px-4 sm:px-6 lg:px-8">
          <Breadcrumb items={checkoutBreadcrumb} />
        </div>
        <section className="mx-auto max-w-2xl rounded-xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="mt-4 text-2xl font-black text-slate-900">Đặt hàng thành công</h1>
          <p className="mt-2 text-sm text-slate-600">Mã đơn hàng của bạn là <strong>{createdOrder.orderCode}</strong>.</p>
          {createdOrder.requiresShippingConfirmation
            ? <p className="mt-2 text-sm text-amber-800">Đơn COD đã được gửi. Nhân viên PNTECH sẽ gọi đến <strong>{receiverPhone || defaultReceiverPhone}</strong> để xác nhận phí giao hàng và tổng tiền trước khi giao.</p>
            : <><p className="mt-2 text-sm text-slate-600">Thanh toán khi nhận hàng (COD): <strong>{money(Number(createdOrder.totalAmount))}</strong>.</p><p className="mt-2 text-sm text-slate-600">Nhân viên PNTECH sẽ liên hệ xác nhận đơn hàng.</p></>}
          {invoiceRequested ? <p className="mt-3 rounded-lg border border-blue-100 bg-blue-50 p-3 text-left text-sm leading-5 text-blue-900">Yêu cầu xuất hóa đơn đã được lưu cùng đơn hàng. Nhân viên PNTECH sẽ kiểm tra thông tin trước khi xử lý hóa đơn.</p> : null}
          <div className="mt-5 flex items-start gap-3 rounded-lg border border-blue-100 bg-blue-50 p-4 text-left">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-vnx-primary" />
            <p className="text-sm leading-6 text-slate-700">
              {confirmationEmailStatus === "SENT"
                ? <>Email xác nhận đơn hàng đã được gửi đến <strong>{receiverEmail || user?.email}</strong>.</>
                : confirmationEmailStatus === "FAILED"
                  ? <>Đơn đã được ghi nhận nhưng email xác nhận chưa gửi được đến <strong>{receiverEmail || user?.email}</strong>. PNTECH sẽ kiểm tra và hỗ trợ bạn.</>
                : <>Đơn đã được ghi nhận. {confirmationEmailStatus === "SKIPPED" ? "Email xác nhận chưa được gửi vì đơn đã bị hủy." : "Email xác nhận đang được gửi"}{(receiverEmail || user?.email) ? <> đến <strong>{receiverEmail || user?.email}</strong></> : null}.</>}
            </p>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {authStatus === "authenticated"
              ? <Link href={`/tai-khoan/?tab=orders&orderId=${encodeURIComponent(createdOrder.id)}`} className="inline-flex cursor-pointer items-center justify-center rounded-[2px] border border-vnx-primary px-5 py-3 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc]">Xem đơn vừa mua</Link>
              : <Link href={`/tra-cuu-don/?orderCode=${encodeURIComponent(createdOrder.orderCode)}`} className="inline-flex cursor-pointer items-center justify-center rounded-[2px] border border-vnx-primary px-5 py-3 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc]">Tra cứu đơn hàng</Link>}
            <Link href="/san-pham/" className="inline-flex cursor-pointer items-center justify-center rounded-[2px] bg-vnx-primary px-5 py-3 text-sm font-bold text-white hover:bg-vnx-primary-hover">Tiếp tục mua sắm</Link>
          </div>
        </section>
      </main>
    );
  }

  if (authStatus === "loading" || !hydrated || !cartReady) {
    return <PublicPageSkeleton kind="checkout" />;
  }
  return (
    <main className="min-h-[70vh] bg-slate-50 py-8 sm:py-12">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="mb-4">
          <Breadcrumb items={checkoutBreadcrumb} />
        </div>
        <h1 className="mb-2 text-2xl font-black text-slate-900">Thông tin giao hàng</h1>
        <p className="mb-7 text-sm text-slate-600">Kiểm tra thông tin, chọn phương thức thanh toán và xác nhận đơn hàng.</p>
        {authStatus !== "authenticated" ? <p className="mb-4 rounded-[2px] border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">Bạn có thể đặt hàng không cần tạo tài khoản. Hãy nhập email và số điện thoại chính xác để nhận xác nhận đơn.</p> : null}
        <form ref={checkoutFormRef} noValidate onSubmit={submitOrder} className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><MapPin className="h-5 w-5 text-vnx-primary" /> Người nhận</h2>
            {user && savedAddressesLoading ? (
              <p className="text-sm text-slate-500">Đang kiểm tra sổ địa chỉ...</p>
            ) : savedAddresses.length > 0 ? (
              <fieldset className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div>
                  <legend className="text-sm font-bold text-slate-900">Chọn địa chỉ giao hàng</legend>
                  <p className="mt-1 text-xs text-slate-500">Chọn địa chỉ đã lưu hoặc nhập địa chỉ khác cho đơn hàng này.</p>
                </div>
                <div className="grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
                  {savedAddresses.map((address) => (
                    <label key={address.id} className={`flex cursor-pointer items-start gap-3 rounded-md border bg-white p-3 transition ${selectedSavedAddressId === address.id ? "border-vnx-primary ring-1 ring-vnx-primary/20" : "border-slate-200 hover:border-slate-300"}`}>
                      <input type="radio" name="savedShippingAddress" value={address.id} checked={selectedSavedAddressId === address.id} onChange={() => applySavedAddress(address)} className="mt-1 accent-blue-700" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                          {address.label}
                          {address.isDefault && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide text-blue-700">Mặc định</span>}
                        </span>
                        <span className="mt-1 block text-xs font-semibold text-slate-700">{address.receiverName} · {address.receiverPhone}</span>
                        <span className="mt-1 block text-xs leading-5 text-slate-500">{[address.addressDetail, address.wardName, address.districtName, address.provinceName].filter(Boolean).join(", ")}</span>
                      </span>
                    </label>
                  ))}
                  <label className={`flex cursor-pointer items-center gap-3 rounded-md border border-dashed bg-white p-3 text-sm font-semibold transition sm:col-span-2 ${selectedSavedAddressId ? "border-slate-300 text-slate-700 hover:border-vnx-primary" : "border-vnx-primary text-vnx-primary ring-1 ring-vnx-primary/20"}`}>
                    <input type="radio" name="savedShippingAddress" value="custom" checked={!selectedSavedAddressId} onChange={useCustomAddress} className="accent-blue-700" />
                    <span>Nhập địa chỉ khác cho đơn hàng này</span>
                  </label>
                </div>
            </fieldset>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">Họ và tên<input required minLength={2} maxLength={120} value={receiverName ?? user?.fullName ?? ""} onBlur={(event) => touchAndValidate("receiverName", event.target.value)} onChange={(e) => { addressTouched.current = true; setSelectedSavedAddressId(""); setReceiverName(e.target.value); validateAfterTouch("receiverName", e.target.value); }} aria-invalid={Boolean(fieldErrors.receiverName)} className={fieldInputClass("receiverName")} />{fieldErrors.receiverName ? <span role="alert" className="mt-1 block text-xs font-normal text-red-700">{fieldErrors.receiverName}</span> : null}</label>
              <label className="text-sm font-semibold text-slate-700">Số điện thoại<input required inputMode="tel" autoComplete="tel" maxLength={24} value={receiverPhone ?? defaultReceiverPhone} onBlur={(event) => touchAndValidate("receiverPhone", event.target.value)} onChange={(e) => { addressTouched.current = true; setSelectedSavedAddressId(""); setReceiverPhone(e.target.value); validateAfterTouch("receiverPhone", e.target.value); }} aria-invalid={Boolean(fieldErrors.receiverPhone)} className={fieldInputClass("receiverPhone")} />{fieldErrors.receiverPhone ? <span role="alert" className="mt-1 block text-xs font-normal text-red-700">{fieldErrors.receiverPhone}</span> : null}</label>
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Email<input required type="email" autoComplete="email" maxLength={254} value={receiverEmail ?? user?.email ?? ""} onBlur={(event) => touchAndValidate("receiverEmail", event.target.value)} onChange={(e) => { setReceiverEmail(e.target.value); validateAfterTouch("receiverEmail", e.target.value); }} aria-invalid={Boolean(fieldErrors.receiverEmail)} className={fieldInputClass("receiverEmail")} />{fieldErrors.receiverEmail ? <span role="alert" className="mt-1 block text-xs font-normal text-red-700">{fieldErrors.receiverEmail}</span> : null}</label>
              <fieldset className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 sm:col-span-2">
                <legend className="px-1 text-sm font-bold text-slate-900">Hóa đơn</legend>
                <label className="flex cursor-pointer items-start gap-2 text-sm font-medium text-slate-700">
                  <input type="checkbox" checked={invoiceRequested} onChange={(event) => { setInvoiceRequested(event.target.checked); setInvoiceConfirmed(false); setInvoiceError(""); }} className="mt-0.5 h-4 w-4 shrink-0 accent-blue-700" />
                  Tôi cần xuất hóa đơn
                </label>
                {invoiceRequested ? (
                  <div className="space-y-3 border-t border-slate-200 pt-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className={`flex cursor-pointer items-center gap-2 rounded-md border bg-white p-3 text-sm font-medium ${buyerType === "PERSONAL" ? "border-vnx-primary ring-1 ring-vnx-primary/20" : "border-slate-200"}`}>
                        <input type="radio" name="buyerType" value="PERSONAL" checked={buyerType === "PERSONAL"} onChange={() => { setBuyerType("PERSONAL"); setInvoiceUsesShippingInfo(true); setInvoiceConfirmed(false); setInvoiceError(""); }} className="accent-blue-700" />
                        Cá nhân
                      </label>
                      <label className={`flex cursor-pointer items-center gap-2 rounded-md border bg-white p-3 text-sm font-medium ${buyerType === "BUSINESS" ? "border-vnx-primary ring-1 ring-vnx-primary/20" : "border-slate-200"}`}>
                        <input type="radio" name="buyerType" value="BUSINESS" checked={buyerType === "BUSINESS"} onChange={() => { setBuyerType("BUSINESS"); setInvoiceUsesShippingInfo(false); setInvoiceConfirmed(false); setInvoiceError(""); }} className="accent-blue-700" />
                        Doanh nghiệp
                      </label>
                    </div>
                    {buyerType === "PERSONAL" ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700 sm:col-span-2"><input type="checkbox" checked={invoiceUsesShippingInfo} onChange={(event) => { setInvoiceUsesShippingInfo(event.target.checked); setInvoiceConfirmed(false); }} className="mt-0.5 h-4 w-4 shrink-0 accent-blue-700" /><span>Dùng tên, địa chỉ và email ở phần giao hàng cho hóa đơn</span></label>
                        {invoiceUsesShippingInfo ? <p className="text-xs leading-5 text-slate-600 sm:col-span-2">Hóa đơn sẽ dùng thông tin người nhận và địa chỉ bạn đã chọn hoặc nhập ở trên.</p> : <>
                          <label className="text-sm font-semibold text-slate-700">Tên người mua<input required maxLength={200} autoComplete="name" value={invoiceName} onChange={(event) => { setInvoiceName(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Họ tên người mua trên hóa đơn" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                          <label className="text-sm font-semibold text-slate-700">Email nhận hóa đơn<input required type="email" maxLength={254} autoComplete="email" value={invoiceEmail} onChange={(event) => { setInvoiceEmail(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Email gửi hóa đơn" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Địa chỉ người mua<input required maxLength={250} autoComplete="street-address" value={invoiceAddress} onChange={(event) => { setInvoiceAddress(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Địa chỉ cần ghi trên hóa đơn" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                        </>}
                        <label className="text-sm font-semibold text-slate-700">Mã số thuế / Số định danh cá nhân <span className="font-normal text-slate-400">(nếu muốn ghi)</span><input maxLength={20} value={invoiceTaxCode} onChange={(event) => { setInvoiceTaxCode(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Mã số thuế hoặc số định danh cá nhân" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <p className="text-xs leading-5 text-slate-600 sm:col-span-2">Tên công ty, địa chỉ và mã số thuế cần khớp thông tin đăng ký doanh nghiệp/thuế.</p>
                        <label className="text-sm font-semibold text-slate-700">Tên công ty<input required maxLength={200} autoComplete="organization" value={invoiceName} onChange={(event) => { setInvoiceName(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Tên công ty xuất hóa đơn" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                        <label className="text-sm font-semibold text-slate-700">Mã số thuế<input required maxLength={20} value={invoiceTaxCode} onChange={(event) => { setInvoiceTaxCode(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} inputMode="numeric" placeholder="Mã số thuế" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Địa chỉ công ty<input required maxLength={250} autoComplete="street-address" value={invoiceAddress} onChange={(event) => { setInvoiceAddress(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Địa chỉ đăng ký xuất hóa đơn" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                        <label className="text-sm font-semibold text-slate-700">Email nhận hóa đơn<input required type="email" maxLength={254} autoComplete="email" value={invoiceEmail} onChange={(event) => { setInvoiceEmail(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Email gửi hóa đơn (có thể dùng email tài khoản)" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                        <label className="text-sm font-semibold text-slate-700">Người đại diện / liên hệ <span className="font-normal text-slate-400">(không bắt buộc)</span><input maxLength={120} autoComplete="name" value={invoiceRepresentative} onChange={(event) => { setInvoiceRepresentative(event.target.value); setInvoiceConfirmed(false); setInvoiceError(""); }} placeholder="Nếu khác người đặt hàng" className="mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
                      </div>
                    )}
                    <label className="flex cursor-pointer items-start gap-2 text-xs leading-5 text-slate-600"><input type="checkbox" checked={invoiceConfirmed} onChange={(event) => { setInvoiceConfirmed(event.target.checked); setInvoiceError(""); }} className="mt-1 h-4 w-4 shrink-0 accent-blue-700" /><span>Tôi xác nhận thông tin xuất hóa đơn trên là chính xác.</span></label>
                    {invoiceError ? <p role="alert" className="text-sm text-red-700">{invoiceError}</p> : null}
                  </div>
                ) : null}
              </fieldset>
              {!selectedSavedAddressId && <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
                <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                  <p className="text-sm font-semibold text-slate-800">Địa chỉ giao hàng</p>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                    <input type="checkbox" checked={addressFormat === "LEGACY"} onChange={(event) => changeAddressFormat(event.target.checked ? "LEGACY" : "CURRENT")} className="h-4 w-4 cursor-pointer rounded border-slate-300 text-vnx-primary focus:ring-vnx-primary" />
                    Dùng địa chỉ trước sáp nhập (có quận/huyện)
                  </label>
                </div>
                <AddressAutocomplete label="Tỉnh / Thành phố" value={provinceCode} choices={provinces} placeholder="Nhập để tìm tỉnh / thành phố" loading={provincesLoading} error={fieldErrors.provinceCode} onBlur={() => touchAndValidate("provinceCode", provinceCode)} onSelect={selectProvince} />
                {addressFormat === "LEGACY" && <AddressAutocomplete key={`district-${provinceCode}`} label="Quận / Huyện" value={districtCode} choices={districts} placeholder={provinceCode ? "Nhập để tìm quận / huyện" : "Chọn tỉnh / thành phố trước"} disabled={!provinceCode} loading={wardsLoading && !districts.length} onSelect={selectDistrict} />}
                <AddressAutocomplete key={`${provinceCode}-${districtCode}`} label="Phường / Xã / Đặc khu" value={wardCode} choices={wards} placeholder={addressFormat === "LEGACY" ? (districtCode ? "Nhập để tìm phường / xã" : "Chọn quận / huyện trước") : (provinceCode ? "Nhập để tìm phường / xã" : "Chọn tỉnh / thành phố trước")} disabled={addressFormat === "LEGACY" ? !districtCode : !provinceCode} loading={wardsLoading} error={fieldErrors.wardCode} onBlur={() => touchAndValidate("wardCode", wardCode)} onSelect={(code) => { addressTouched.current = true; setSelectedSavedAddressId(""); setWardCode(code); if (code) clearFieldErrors("wardCode"); else if (touchedFields.wardCode) setFieldErrors((current) => ({ ...current, wardCode: validateCheckoutField("wardCode", code) })); }} />
                <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Địa chỉ cụ thể<input required minLength={3} maxLength={250} value={addressDetail} onBlur={(event) => touchAndValidate("addressDetail", event.target.value)} onChange={(e) => { addressTouched.current = true; setSelectedSavedAddressId(""); setAddressDetail(e.target.value); validateAfterTouch("addressDetail", e.target.value); }} aria-invalid={Boolean(fieldErrors.addressDetail)} placeholder="Số nhà, tên đường, tòa nhà, thôn/xóm..." className={fieldInputClass("addressDetail")} />{fieldErrors.addressDetail ? <span role="alert" className="mt-1 block text-xs font-normal text-red-700">{fieldErrors.addressDetail}</span> : null}</label>
              </div>}
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Ghi chú<textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="mt-1.5 w-full rounded border border-slate-300 p-3 font-normal" /></label>
            </div>
            {shippingFeeError ? <p className="rounded-[2px] bg-red-50 p-3 text-sm text-red-700" role="alert">{shippingFeeError}</p> : null}
            {canRequestShippingCall ? <p role="status" className="rounded-[2px] border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-900">Tỉnh/thành này chưa được cấu hình phí giao hàng. Bạn có thể gửi yêu cầu COD để nhân viên liên hệ xác nhận phí trước khi giao.</p> : null}
            {provinceError ? <div className="flex items-center justify-between gap-3 rounded bg-red-50 p-3 text-sm text-red-700" role="alert"><span>{provinceError}</span><button type="button" className="shrink-0 cursor-pointer font-semibold underline" onClick={() => { setProvinceError(""); setProvincesLoading(true); readAddressList<AddressOption>(`/logistics/addresses/provinces?format=${addressFormat}`).then(setProvinces).catch((error: Error) => setProvinceError(error.message)).finally(() => setProvincesLoading(false)); }}>Thử lại</button></div> : null}
            {wardError ? <div className="flex items-center justify-between gap-3 rounded bg-red-50 p-3 text-sm text-red-700" role="alert"><span>{wardError}</span><button type="button" className="shrink-0 cursor-pointer font-semibold underline" onClick={() => selectProvince(provinceCode)}>Thử lại</button></div> : null}
          </section>

          <aside className="h-fit rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-24">
            <h2 className="text-lg font-bold text-slate-900">Đơn hàng của bạn</h2>
            <div className="mt-4 divide-y divide-slate-100 border-y border-slate-100">
              {checkoutItems.map((item) => {
                const price = verifiedItems[item.product.variantId]?.price ?? 0;
                const comparePrice = verifiedItems[item.product.variantId]?.comparePrice;
                return <div key={item.product.variantId} className="flex justify-between gap-3 py-3 text-sm"><span className="text-slate-700">{item.product.name} × {item.quantity}</span><span className="shrink-0 text-right"><strong className="block text-slate-900">{money(price * item.quantity)}</strong>{comparePrice != null && comparePrice > price && <del className="block text-xs text-slate-400">{money(comparePrice * item.quantity)}</del>}</span></div>;
              })}
              {checkoutItems.length === 0 ? <p className="py-4 text-sm text-amber-800">Không có mặt hàng đã chọn và đủ điều kiện đặt hàng.</p> : null}
            </div>
            <section className="mt-4 rounded-lg border border-slate-200 p-3">
              <h3 className="text-sm font-bold text-slate-900">Voucher</h3>
              {authStatus === "authenticated" ? <>
                <button type="button" disabled={couponApplying || !checkoutItems.length} onClick={() => void openCouponPicker()} className="mt-2 flex h-10 w-full cursor-pointer items-center justify-between rounded-[2px] border border-slate-300 px-3 text-left text-sm font-semibold text-slate-700 hover:border-vnx-primary hover:text-vnx-primary disabled:cursor-not-allowed disabled:opacity-50"><span className="inline-flex items-center gap-2"><Tag className="h-4 w-4"/>{appliedCoupon ? `Đổi voucher · ${appliedCoupon.code}` : "Chọn voucher"}</span><span aria-hidden="true">›</span></button>
                {appliedCoupon && <div role="status" className="mt-2 flex items-center justify-between gap-2 text-xs font-medium text-emerald-700"><span>Đã áp dụng {appliedCoupon.code} · tiết kiệm {money(appliedCoupon.discountAmount)}{appliedCoupon.name ? ` (${appliedCoupon.name})` : ""}</span><button type="button" onClick={() => { setAppliedCoupon(null); setCouponCode(""); setCouponError(""); }} className="shrink-0 cursor-pointer underline">Bỏ voucher</button></div>}
                {couponError && <p role="alert" className="mt-2 text-xs text-red-700">{couponError}</p>}
              </> : <p className="mt-1 text-sm leading-5 text-slate-600">Đăng nhập để sử dụng voucher và nhận ưu đãi dành cho bạn. <Link href="/dang-nhap?returnUrl=%2Fthanh-toan%2F" onClick={saveCheckoutDraftForLogin} className="cursor-pointer font-bold text-vnx-primary underline">Đăng nhập</Link></p>}
            </section>
            <div className="mt-4 flex justify-between text-sm text-slate-600"><span>Tiền hàng (chưa VAT)</span><span>{money(total)}</span></div>
            {appliedCoupon && <div className="mt-2 flex justify-between text-sm text-emerald-700"><span>Voucher {appliedCoupon.code}</span><span>−{money(appliedCoupon.discountAmount)}</span></div>}
            <div className="mt-2 flex justify-between text-sm text-slate-600"><span>VAT sản phẩm</span><span>{money(appliedCoupon?.vatAmount ?? vatTotal)}</span></div>
            <div className="mt-2 flex justify-between text-sm text-slate-600"><span>Phí giao hàng</span><span>{shippingFeeLoading ? "Đang tải..." : fallbackShippingFee !== null ? money(fallbackShippingFee) : canRequestShippingCall ? "Chờ xác nhận" : "Chưa có phí"}</span></div>
            <div className="mt-3 flex justify-between border-t border-slate-200 pt-4 text-base font-black"><span>{canRequestShippingCall ? "Tiền hàng + VAT" : "Tổng cộng"}</span><span className="text-red-600">{money(total - (appliedCoupon?.discountAmount ?? 0) + (appliedCoupon?.vatAmount ?? vatTotal) + (fallbackShippingFee ?? 0))}</span></div>
            <fieldset className="mt-5 space-y-3">
              <legend className="mb-2 text-sm font-bold text-slate-900">Phương thức thanh toán</legend>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                <input type="radio" name="paymentMethod" value="COD" checked={canRequestShippingCall || paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} className="mt-1" />
                <span><strong>Thanh toán khi nhận hàng (COD)</strong><span className="mt-1 block text-xs text-slate-500">Thanh toán cho đơn vị giao hàng khi nhận hàng.</span></span>
              </label>
              <label className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${vnpayEnabled && !canRequestShippingCall ? "cursor-pointer border-slate-200" : "cursor-not-allowed border-slate-100 opacity-60"}`}>
                <input type="radio" name="paymentMethod" value="VNPAY" checked={!canRequestShippingCall && paymentMethod === "VNPAY"} disabled={!vnpayEnabled || canRequestShippingCall} onChange={() => setPaymentMethod("VNPAY")} className="mt-1" />
                <span><strong>Thanh toán online qua VNPay</strong><span className="mt-1 block text-xs text-slate-500">{canRequestShippingCall ? "Chỉ hỗ trợ COD khi phí giao hàng cần được xác nhận qua điện thoại." : vnpayEnabled ? "Chuyển đến cổng VNPay bảo mật để hoàn tất thanh toán." : "Đang chờ cấu hình merchant VNPay."}</span></span>
              </label>
            </fieldset>
            {submitError ? <p className="mt-4 flex gap-2 rounded bg-red-50 p-3 text-sm text-red-700" role="alert"><AlertCircle className="h-5 w-5 shrink-0" />{submitError}</p> : null}
            <button type="submit" disabled={submitting || isVerifying || shippingFeeLoading || Boolean(shippingFeeError) || (!fallbackShippingFee && !canRequestShippingCall) || checkoutItems.length === 0 || !provinces.length || provincesLoading || Boolean(provinceError)} className="mt-5 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300">
              {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {submitting ? "Đang tạo đơn..." : canRequestShippingCall ? "Gửi yêu cầu đặt hàng" : paymentMethod === "VNPAY" ? "Tiếp tục thanh toán VNPay" : "Xác nhận đặt hàng COD"}
            </button>
            <Link href="/gio-hang/" className="mt-3 block cursor-pointer text-center text-sm font-semibold text-vnx-primary hover:underline">Quay lại giỏ hàng</Link>
          </aside>
        </form>
      </div>
      {orderReviewDialog && <div className="fixed inset-0 z-[140] grid place-items-center bg-slate-950/60 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="order-review-title" className="flex max-h-[88dvh] w-full max-w-xl flex-col rounded-[2px] bg-white shadow-2xl">
          <header className="border-b border-slate-200 p-5"><h2 id="order-review-title" className="text-lg font-bold text-slate-900">Xác nhận đặt đơn</h2><p className="mt-1 text-sm text-slate-600">Kiểm tra lần cuối số lượng, phiên bản sản phẩm và thông tin nhận hàng.</p></header>
          <div className="min-h-0 space-y-2 overflow-y-auto p-4">
            {checkoutItems.map((item) => <div key={item.product.variantId} className="flex items-start justify-between gap-3 rounded border border-slate-200 p-3">
              <div className="min-w-0">{item.pcBuild && <p className="text-xs font-bold text-vnx-primary">Bộ PC: {item.pcBuild.name}</p>}<p className="text-sm font-semibold text-slate-900">{item.product.name}</p><p className="mt-1 text-xs text-slate-600">{item.product.variantName || "Phiên bản mặc định"}{item.product.sku ? ` · SKU: ${item.product.sku}` : ""}</p></div>
              <span className="shrink-0 text-sm font-bold text-slate-800">× {item.quantity}</span>
            </div>)}
            <div className="rounded bg-slate-50 p-3 text-sm text-slate-700"><p><strong>Người nhận:</strong> {receiverName || user?.fullName} · {receiverPhone || defaultReceiverPhone}</p><p className="mt-1"><strong>Địa chỉ:</strong> {addressDetail}, {wards.find((ward) => ward.id === wardCode)?.name}, {provinces.find((province) => province.id === provinceCode)?.name}</p><p className="mt-1"><strong>Thanh toán:</strong> {canRequestShippingCall ? "Nhân viên xác nhận phí giao hàng và COD" : paymentMethod === "VNPAY" ? "VNPay" : "COD"}</p><p className="mt-1 font-bold text-red-600">Tạm tính: {money(total - (appliedCoupon?.discountAmount ?? 0) + (appliedCoupon?.vatAmount ?? vatTotal) + (fallbackShippingFee ?? 0))}</p></div>
            <p className="rounded border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Hiện bạn chưa thể tự hủy đơn trên website. Vui lòng kiểm tra kỹ thông tin trước khi xác nhận.</p>
          </div>
          <footer className="flex justify-end gap-2 border-t border-slate-200 p-4"><button type="button" onClick={() => setOrderReviewDialog(false)} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Quay lại kiểm tra</button><button type="button" disabled={submitting} onClick={() => { orderConfirmed.current = true; setOrderReviewDialog(false); checkoutFormRef.current?.requestSubmit(); }} className="h-10 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">Xác nhận đặt đơn</button></footer>
        </section>
      </div>}
      {shippingRequestDialog && <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/50 p-4" role="presentation">
        <section role="dialog" aria-modal="true" aria-labelledby="shipping-request-title" className="w-full max-w-lg rounded-[2px] bg-white p-5 shadow-2xl">
          <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-[2px] bg-amber-50 text-amber-700"><Phone className="h-5 w-5" aria-hidden="true" /></span><div><h2 id="shipping-request-title" className="text-lg font-bold text-slate-900">Gửi yêu cầu đặt hàng?</h2><p className="mt-1 text-sm leading-5 text-slate-600">Địa chỉ của bạn hiện chưa tìm được đơn vị vận chuyển phù hợp. Nhân viên PNTECH sẽ liên hệ để xác nhận phí giao hàng và tổng tiền COD trước khi giao.</p></div></div>
          <div className="mt-4 rounded-[2px] border border-slate-200 bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-500">Số điện thoại nhân viên sẽ gọi</p><p className="mt-1 text-base font-bold text-slate-900">{receiverPhone || defaultReceiverPhone}</p></div>
          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm leading-5 text-slate-700"><input type="checkbox" checked={phoneConfirmed} onChange={(event) => setPhoneConfirmed(event.target.checked)} className="mt-1 accent-blue-700" /><span>Tôi xác nhận số điện thoại trên chính xác và có thể nhận cuộc gọi từ PNTECH.</span></label>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setShippingRequestDialog(false)} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Kiểm tra lại</button><button type="button" disabled={!phoneConfirmed || submitting} onClick={() => { manualShippingRequest.current = true; setShippingRequestDialog(false); checkoutFormRef.current?.requestSubmit(); }} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />Xác nhận gửi yêu cầu</button></div>
        </section>
      </div>}
      {couponPickerOpen && <div className="fixed inset-0 z-[130] grid place-items-center bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setCouponPickerOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="coupon-picker-title" className="flex max-h-[88dvh] w-full max-w-2xl flex-col rounded-[2px] bg-white shadow-2xl">
          <header className="flex items-start justify-between border-b border-slate-200 p-5"><div><h2 id="coupon-picker-title" className="text-lg font-bold text-slate-900">Chọn voucher</h2><p className="mt-1 text-sm text-slate-500">Voucher phù hợp với đơn hàng sẽ được áp dụng ngay.</p></div><button type="button" aria-label="Đóng" onClick={() => setCouponPickerOpen(false)} className="cursor-pointer rounded p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button></header>
          <div className="min-h-0 space-y-3 overflow-y-auto p-4">
            {couponsLoading ? <p className="py-10 text-center text-sm text-slate-500">Đang tải voucher…</p> : couponsLoadError ? <div className="py-8 text-center"><p role="alert" className="text-sm text-red-700">{couponsLoadError}</p><button type="button" onClick={() => void openCouponPicker()} className="mt-3 cursor-pointer text-sm font-semibold text-vnx-primary underline">Thử lại</button></div> : availableCoupons.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">Hiện chưa có voucher dành cho bạn.</p> : [...availableCoupons].sort((a, b) => Number(b.applicable) - Number(a.applicable)).map((coupon) => <article key={coupon.code} className={`rounded-[2px] border p-4 ${coupon.applicable ? "border-blue-200 bg-blue-50/40" : "border-slate-200 bg-slate-50"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-900">{coupon.name}</h3><span className="rounded-[2px] bg-white px-2 py-0.5 font-mono text-xs font-bold text-vnx-primary ring-1 ring-slate-200">{coupon.code}</span></div>{coupon.description && <p className="mt-1 text-sm text-slate-600">{coupon.description}</p>}</div><p className="shrink-0 text-sm font-bold text-rose-700">{coupon.discountType === "PERCENTAGE" ? `Giảm ${coupon.discountValue}%` : `Giảm ${money(coupon.discountValue)}`}{coupon.maximumDiscountAmount ? <span className="block text-right text-xs font-normal text-slate-500">Tối đa {money(coupon.maximumDiscountAmount)}</span> : null}</p></div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600"><span>Giá trị sản phẩm đủ điều kiện tối thiểu: {coupon.minimumOrderAmount ? money(coupon.minimumOrderAmount) : "Không yêu cầu"}</span><span>{coupon.allowOnDiscountedProducts ? "Dùng được cùng sản phẩm giảm giá" : "Không áp dụng cho sản phẩm đã giảm giá"}</span><span>Không gồm phí vận chuyển</span><span>{coupon.remainingUsesPerUser == null ? "Không giới hạn lượt mỗi tài khoản" : `Bạn còn ${coupon.remainingUsesPerUser} lượt`}</span>{coupon.remainingUses != null && <span>Còn {coupon.remainingUses} lượt toàn hệ thống</span>}<span>Hết hạn: {new Date(coupon.endAt).toLocaleDateString("vi-VN")}</span></div>
              {coupon.applicable ? <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold text-emerald-700">Ước tính tiết kiệm {money(coupon.discountAmount)}</span><button type="button" disabled={couponApplying} onClick={() => void applyCoupon(coupon.code)} className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">{couponApplying ? "Đang áp dụng…" : "Dùng voucher"}</button></div> : <p className="mt-3 text-sm font-medium text-amber-800">{coupon.reason}</p>}
            </article>)}
          </div>
        </section>
      </div>}
    </main>
  );
}
