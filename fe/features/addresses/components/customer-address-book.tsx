"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, LoaderCircle, MapPin, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { AddressAutocomplete, type AddressOption } from "./address-autocomplete";
import { customerAddressApi } from "../api/customer-address.api";
import type { CustomerAddress, CustomerAddressInput } from "../types/customer-address.type";
import { browserApi } from "@/lib/http/browser-api";

const emptyDraft: CustomerAddressInput = {
  label: "",
  receiverName: "",
  receiverPhone: "",
  addressFormat: "CURRENT",
  provinceCode: "",
  districtCode: null,
  wardCode: "",
  addressDetail: "",
};

async function readAddressList(path: string): Promise<AddressOption[]> {
  return browserApi<AddressOption[]>(path, { cache: "no-store" });
}

export function CustomerAddressBook() {
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [provinces, setProvinces] = useState<AddressOption[]>([]);
  const [wards, setWards] = useState<AddressOption[]>([]);
  const [districts, setDistricts] = useState<AddressOption[]>([]);
  const [draft, setDraft] = useState<CustomerAddressInput>(emptyDraft);
  const [editing, setEditing] = useState<CustomerAddress | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [provinceLoading, setProvinceLoading] = useState(true);
  const [wardsLoading, setWardsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const wardRequestId = useRef(0);

  const loadAddresses = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAddresses(await customerAddressApi.list());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải sổ địa chỉ.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    customerAddressApi.list()
      .then((data) => { if (active) { setAddresses(data); setError(""); } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Không thể tải sổ địa chỉ."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    readAddressList(`/logistics/addresses/provinces?format=${draft.addressFormat}`)
      .then((data) => { if (active) setProvinces(data); })
      .catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setProvinceLoading(false); });
    return () => { active = false; };
  }, [draft.addressFormat]);

  function selectProvince(provinceCode: string) {
    setDraft((current) => ({ ...current, provinceCode, districtCode: null, wardCode: "" }));
    setDistricts([]);
    setWards([]);
    const requestId = ++wardRequestId.current;
    if (!provinceCode) return;
    setWardsLoading(true);
    const path = draft.addressFormat === "LEGACY"
      ? `/logistics/addresses/provinces/${encodeURIComponent(provinceCode)}/districts`
      : `/logistics/addresses/provinces/${encodeURIComponent(provinceCode)}/wards`;
    readAddressList(path)
      .then((data) => { if (wardRequestId.current === requestId) { if (draft.addressFormat === "LEGACY") setDistricts(data); else setWards(data); } })
      .catch((cause: Error) => { if (wardRequestId.current === requestId) setError(cause.message); })
      .finally(() => { if (wardRequestId.current === requestId) setWardsLoading(false); });
  }

  function selectDistrict(districtCode: string) {
    setDraft((current) => ({ ...current, districtCode, wardCode: "" }));
    setWards([]);
    const requestId = ++wardRequestId.current;
    if (!districtCode) return;
    setWardsLoading(true);
    readAddressList(`/logistics/addresses/districts/${encodeURIComponent(districtCode)}/wards`)
      .then((data) => { if (wardRequestId.current === requestId) setWards(data); })
      .catch((cause: Error) => { if (wardRequestId.current === requestId) setError(cause.message); })
      .finally(() => { if (wardRequestId.current === requestId) setWardsLoading(false); });
  }

  function startCreate() {
    setEditing(null);
    setDraft(emptyDraft);
    setWards([]);
    setError("");
    setSuccess("");
    setFormOpen(true);
  }

  async function startEdit(address: CustomerAddress) {
    setEditing(address);
    setDraft({
      addressFormat: address.addressFormat,
      label: address.label,
      receiverName: address.receiverName,
      receiverPhone: address.receiverPhone,
      provinceCode: address.provinceCode,
      districtCode: address.districtCode,
      wardCode: address.wardCode,
      addressDetail: address.addressDetail,
    });
    setError("");
    setSuccess("");
    setWards([]);
    setFormOpen(true);
    const requestId = ++wardRequestId.current;
    setWardsLoading(true);
    try {
      if (address.addressFormat === "LEGACY") {
        const data = await readAddressList(`/logistics/addresses/provinces/${encodeURIComponent(address.provinceCode)}/districts`);
        if (wardRequestId.current !== requestId) return;
        setDistricts(data);
        if (address.districtCode) setWards(await readAddressList(`/logistics/addresses/districts/${encodeURIComponent(address.districtCode)}/wards`));
      } else {
        const data = await readAddressList(`/logistics/addresses/provinces/${encodeURIComponent(address.provinceCode)}/wards`);
        if (wardRequestId.current === requestId) setWards(data);
      }
    } catch (cause) {
      if (wardRequestId.current === requestId) setError(cause instanceof Error ? cause.message : "Không tải được phường/xã.");
    } finally {
      if (wardRequestId.current === requestId) setWardsLoading(false);
    }
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setDraft(emptyDraft);
    setWards([]);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!draft.provinceCode || !draft.wardCode || (draft.addressFormat === "LEGACY" && !draft.districtCode)) {
      setError("Vui lòng chọn đầy đủ tỉnh/thành phố, quận/huyện và phường/xã theo cấu trúc địa chỉ.");
      return;
    }
    setSaving(true);
    try {
      if (editing) await customerAddressApi.update(editing.id, draft);
      else await customerAddressApi.create(draft);
      await loadAddresses();
      closeForm();
      setSuccess(editing ? "Đã cập nhật địa chỉ." : "Đã lưu địa chỉ.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được địa chỉ.");
    } finally {
      setSaving(false);
    }
  }

  async function markDefault(id: string) {
    setError("");
    setSuccess("");
    try {
      await customerAddressApi.setDefault(id);
      await loadAddresses();
      setSuccess("Đã đặt địa chỉ mặc định.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không cập nhật được địa chỉ mặc định.");
    }
  }

  async function removeAddress(id: string) {
    setError("");
    setSuccess("");
    try {
      await customerAddressApi.remove(id);
      setConfirmDeleteId(null);
      await loadAddresses();
      setSuccess("Đã xóa địa chỉ.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không xóa được địa chỉ.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-vnx-navy">Sổ địa chỉ</h2>
          <p className="mt-1 text-xs text-slate-500">Lưu địa chỉ giao hàng để đặt hàng nhanh hơn.</p>
        </div>
        {!formOpen && <button type="button" onClick={startCreate} className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover cursor-pointer sm:self-auto"><Plus className="h-4 w-4" />Thêm địa chỉ</button>}
      </div>

      {error && <p role="alert" className="flex items-start gap-2 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
      {success && <p role="status" className="flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700"><Check className="mt-0.5 h-4 w-4 shrink-0" />{success}</p>}

      {formOpen && (
        <form onSubmit={submit} className="space-y-5 rounded-md border border-blue-100 bg-blue-50/30 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-bold text-slate-900">{editing ? "Chỉnh sửa địa chỉ" : "Địa chỉ mới"}</h3>
            <button type="button" onClick={closeForm} aria-label="Đóng biểu mẫu" className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"><X className="h-5 w-5" /></button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">Tên gợi nhớ<input required maxLength={40} value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} placeholder="Nhà riêng, Công ty..." className="mt-1.5 h-11 w-full rounded border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
            <label className="text-sm font-semibold text-slate-700">Người nhận<input required minLength={2} maxLength={120} value={draft.receiverName} onChange={(event) => setDraft({ ...draft, receiverName: event.target.value })} className="mt-1.5 h-11 w-full rounded border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Số điện thoại<input required minLength={8} maxLength={24} value={draft.receiverPhone} onChange={(event) => setDraft({ ...draft, receiverPhone: event.target.value })} className="mt-1.5 h-11 w-full rounded border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
            <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
              <p className="text-sm font-semibold text-slate-800">Địa chỉ giao hàng</p>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600"><input type="checkbox" checked={draft.addressFormat === "LEGACY"} onChange={(event) => { ++wardRequestId.current; setProvinceLoading(true); setDraft((current) => ({ ...current, addressFormat: event.target.checked ? "LEGACY" : "CURRENT", provinceCode: "", districtCode: null, wardCode: "" })); setDistricts([]); setWards([]); }} className="h-4 w-4 cursor-pointer rounded border-slate-300 text-vnx-primary focus:ring-vnx-primary" />Dùng địa chỉ trước sáp nhập (có quận/huyện)</label>
            </div>
            <div className="grid gap-4 rounded-[2px] border border-slate-200 bg-white p-4 sm:col-span-2 sm:grid-cols-2">
              <p className="text-xs leading-5 text-slate-600 sm:col-span-2">Chọn tỉnh/thành phố và phường/xã theo địa chỉ của bạn; nếu dùng địa chỉ trước sáp nhập, hãy bật tùy chọn quận/huyện.</p>
              <AddressAutocomplete label="Tỉnh / Thành phố" value={draft.provinceCode} choices={provinces} placeholder="Nhập để tìm tỉnh / thành phố" loading={provinceLoading} onSelect={selectProvince} />
              {draft.addressFormat === "LEGACY" && <AddressAutocomplete key={`district-${draft.provinceCode}`} label="Quận / Huyện" value={draft.districtCode ?? ""} choices={districts} placeholder={draft.provinceCode ? "Nhập để tìm quận / huyện" : "Chọn tỉnh / thành phố trước"} disabled={!draft.provinceCode} loading={wardsLoading} onSelect={selectDistrict} />}
              <AddressAutocomplete key={`${draft.provinceCode}-${draft.districtCode}`} label="Phường / Xã / Đặc khu" value={draft.wardCode} choices={wards} placeholder={draft.addressFormat === "LEGACY" ? (draft.districtCode ? "Nhập để tìm phường / xã" : "Chọn quận / huyện trước") : (draft.provinceCode ? "Nhập để tìm phường / xã" : "Chọn tỉnh / thành phố trước")} disabled={draft.addressFormat === "LEGACY" ? !draft.districtCode : !draft.provinceCode} loading={wardsLoading} onSelect={(wardCode) => setDraft((current) => ({ ...current, wardCode }))} />
              <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Địa chỉ cụ thể<input required minLength={3} maxLength={250} value={draft.addressDetail} onChange={(event) => setDraft({ ...draft, addressDetail: event.target.value })} placeholder="Số nhà, tên đường, tòa nhà, thôn/xóm..." className="mt-1.5 h-11 w-full rounded border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
            </div>
          </div>
          {!addresses.length && !editing && <p className="text-xs text-slate-500">Địa chỉ đầu tiên sẽ tự động được đặt làm mặc định.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving || provinceLoading || !provinces.length} className="inline-flex h-10 items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-5 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:bg-slate-300 cursor-pointer">{saving && <LoaderCircle className="h-4 w-4 animate-spin" />}{saving ? "Đang lưu..." : "Lưu địa chỉ"}</button>
            <button type="button" onClick={closeForm} className="h-10 rounded-[2px] border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">Hủy</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2" aria-label="Đang tải địa chỉ">
          {[0, 1].map((item) => <div key={item} className="h-36 animate-pulse rounded-md border border-slate-200 bg-slate-50" />)}
        </div>
      ) : addresses.length ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {addresses.map((address) => (
            <article key={address.id} className={`rounded-md border p-4 sm:p-5 ${address.isDefault ? "border-blue-200 bg-blue-50/30" : "border-slate-200 bg-white"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-vnx-primary" />
                  <h3 className="truncate font-bold text-slate-900">{address.label}</h3>
                  {address.isDefault && <span className="shrink-0 rounded bg-blue-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-blue-800">Mặc định</span>}
                </div>
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-800">{address.receiverName} <span className="font-normal text-slate-500">· {address.receiverPhone}</span></p>
              <p className="mt-1 text-sm leading-6 text-slate-600">{[address.addressDetail, address.wardName, address.districtName, address.provinceName].filter(Boolean).join(", ")}</p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs font-semibold">
                {!address.isDefault && <button type="button" onClick={() => void markDefault(address.id)} className="inline-flex items-center gap-1.5 text-vnx-primary hover:underline cursor-pointer"><Star className="h-3.5 w-3.5" />Đặt mặc định</button>}
                <button type="button" onClick={() => void startEdit(address)} className="inline-flex items-center gap-1.5 text-slate-600 hover:text-vnx-primary cursor-pointer"><Pencil className="h-3.5 w-3.5" />Sửa</button>
                {confirmDeleteId === address.id ? <><span className="text-red-700">Xóa địa chỉ này?</span><button type="button" onClick={() => void removeAddress(address.id)} className="font-bold text-red-700 hover:underline cursor-pointer">Xóa</button><button type="button" onClick={() => setConfirmDeleteId(null)} className="text-slate-500 hover:underline cursor-pointer">Giữ lại</button></> : <button type="button" onClick={() => setConfirmDeleteId(address.id)} className="inline-flex items-center gap-1.5 text-slate-600 hover:text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" />Xóa</button>}
              </div>
            </article>
          ))}
        </div>
      ) : !error ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center">
          <MapPin className="mx-auto h-9 w-9 text-slate-400" />
          <h3 className="mt-3 font-bold text-slate-800">Bạn chưa lưu địa chỉ nào</h3>
          <p className="mt-1 text-sm text-slate-500">Thêm địa chỉ giao hàng để lần sau đặt hàng nhanh hơn.</p>
          {!formOpen && <button type="button" onClick={startCreate} className="mt-4 inline-flex h-10 items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover cursor-pointer"><Plus className="h-4 w-4" />Thêm địa chỉ</button>}
        </div>
      ) : null}
    </div>
  );
}
