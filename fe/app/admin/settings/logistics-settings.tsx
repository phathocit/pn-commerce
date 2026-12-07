"use client";

import { useEffect, useState } from "react";
import { AlertCircle, BadgeCheck, Bike, Check, ChevronDown, Copy, ExternalLink, LoaderCircle, MapPinned, PackageCheck, Save, ShieldCheck, Truck, Unplug } from "lucide-react";
import { browserApi } from "@/lib/http/browser-api";
import { AdminLoadingPanel } from "@/components/shared/route-skeletons";

type PlaceOption = { id: number; name: string };
type FallbackFee = { addressFormat: "CURRENT" | "LEGACY"; provinceCode: string; provinceName: string; fee: number };
type FallbackProvince = { id: string; name: string };
type LogisticsSettings = {
  shippingFallbackFees: FallbackFee[];
  vietmap: { configured: boolean; keyHint: string; updatedAt: string | null };
  ghn: {
    configured: boolean; readyForRates: boolean; tokenHint: string; shopId: string;
    environment: "STAGING" | "PRODUCTION";
    webhookUrl: string; webhookSecretSet: boolean;
    originProvince: PlaceOption | null; originWard: PlaceOption | null; updatedAt: string | null;
  };
  ahamove: {
    configured: boolean; readyForBooking: boolean; keyHint: string; mobile: string; partnerId: string; registeredName: string;
    apiDomain: string; pickupName: string; pickupMobile: string; pickupAddress: string;
    pickupLat: number | null; pickupLng: number | null; webhookUrl: string; webhookHeaderName: string;
    webhookSecretSet: boolean; updatedAt: string | null;
  };
};
type GhnCredentials = { token?: string; shopId?: string; environment: "STAGING" | "PRODUCTION" };
type Notice = { kind: "success" | "error"; text: string } | null;

const inputClass = "mt-1.5 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-normal text-slate-800 outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] disabled:bg-slate-100";
const primaryButton = "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60";
const secondaryButton = "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-[2px] border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-vnx-primary hover:text-vnx-primary disabled:cursor-wait disabled:opacity-60";

function Status({ ready, children }: { ready: boolean; children: string }) {
  const Icon = ready ? BadgeCheck : AlertCircle;
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] px-2 py-1 text-xs font-medium ring-1 ${ready ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-slate-100 text-slate-600 ring-slate-200"}`}><Icon className="h-3.5 w-3.5" />{children}</span>;
}

function NoticeBox({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const success = notice.kind === "success";
  return <p role="status" className={`mt-4 rounded-[2px] px-3 py-2.5 text-sm ${success ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{notice.text}</p>;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Có lỗi xảy ra. Vui lòng thử lại.";
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value);
}

function IntegrationGuide({ steps, links, note }: {
  steps: string[]; links: { label: string; href: string }[]; note?: string;
}) {
  return <details className="mt-4 rounded-[2px] border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
    <summary className="cursor-pointer font-semibold text-slate-800">Hướng dẫn tích hợp và liên kết portal</summary>
    <ol className="mt-3 grid gap-2 text-sm leading-6 text-slate-700 md:grid-cols-3">
      {steps.map((step, index) => <li key={step} className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">{index + 1}</span><span>{step}</span></li>)}
    </ol>
    {note && <p className="mt-3 text-xs leading-5 text-slate-600">{note}</p>}
    <div className="mt-4 flex flex-wrap gap-2">{links.map((link) => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-vnx-primary transition-colors hover:bg-[#edf7dc]"><ExternalLink className="h-3.5 w-3.5" />{link.label}</a>)}</div>
  </details>;
}

export default function LogisticsSettingsSections() {
  const [settings, setSettings] = useState<LogisticsSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [vietmapKey, setVietmapKey] = useState("");
  const [vietmapBusy, setVietmapBusy] = useState("");
  const [vietmapNotice, setVietmapNotice] = useState<Notice>(null);
  const [ghnToken, setGhnToken] = useState("");
  const [ghnShopId, setGhnShopId] = useState("");
  const [ghnEnvironment, setGhnEnvironment] = useState<GhnCredentials["environment"]>("STAGING");
  const [ghnProvinces, setGhnProvinces] = useState<PlaceOption[]>([]);
  const [ghnWards, setGhnWards] = useState<PlaceOption[]>([]);
  const [originProvinceId, setOriginProvinceId] = useState("");
  const [originWardId, setOriginWardId] = useState("");
  const [ghnBusy, setGhnBusy] = useState("");
  const [ghnNotice, setGhnNotice] = useState<Notice>(null);
  const [ghnWebhookSecret, setGhnWebhookSecret] = useState("");
  const [ghnWebhookBusy, setGhnWebhookBusy] = useState(false);
  const [ghnWebhookCopied, setGhnWebhookCopied] = useState(false);
  const [aha, setAha] = useState({ apiKey: "", mobile: "", partnerId: "", registeredName: "",
    apiDomain: "https://partner-apistg.ahamove.com/v3", pickupName: "", pickupMobile: "",
    pickupAddress: "", pickupLat: "", pickupLng: "" });
  const [ahaBusy, setAhaBusy] = useState("");
  const [ahaNotice, setAhaNotice] = useState<Notice>(null);
  const [ahaWebhookSecret, setAhaWebhookSecret] = useState("");
  const [ahaWebhookBusy, setAhaWebhookBusy] = useState(false);
  const [ahaWebhookCopied, setAhaWebhookCopied] = useState("");
  const [fallbackFees, setFallbackFees] = useState<FallbackFee[]>([]);
  const [fallbackFormat, setFallbackFormat] = useState<"CURRENT" | "LEGACY">("CURRENT");
  const [fallbackProvinces, setFallbackProvinces] = useState<FallbackProvince[]>([]);
  const [fallbackProvinceCode, setFallbackProvinceCode] = useState("");
  const [fallbackFee, setFallbackFee] = useState("");
  const [fallbackBusy, setFallbackBusy] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<Notice>(null);

  async function loadSettings() {
    setLoading(true);
    setPageError("");
    try {
      const data = await browserApi<LogisticsSettings>("/logistics/admin/settings", { cache: "no-store" });
      setSettings(data);
      setFallbackFees(data.shippingFallbackFees ?? []);
      setAha((current) => ({ ...current, apiKey: "", mobile: data.ahamove.mobile,
        partnerId: data.ahamove.partnerId, registeredName: data.ahamove.registeredName,
        apiDomain: data.ahamove.apiDomain, pickupName: data.ahamove.pickupName,
        pickupMobile: data.ahamove.pickupMobile, pickupAddress: data.ahamove.pickupAddress,
        pickupLat: data.ahamove.pickupLat == null ? "" : String(data.ahamove.pickupLat),
        pickupLng: data.ahamove.pickupLng == null ? "" : String(data.ahamove.pickupLng),
      }));
      setGhnShopId(data.ghn.shopId);
      setGhnEnvironment(data.ghn.environment);
      setGhnProvinces([]);
      setGhnWards([]);
      setOriginProvinceId(data.ghn.originProvince ? String(data.ghn.originProvince.id) : "");
      setOriginWardId(data.ghn.originWard ? String(data.ghn.originWard.id) : "");
      if (data.ghn.configured) {
        try {
          const credentials: GhnCredentials = { shopId: data.ghn.shopId, environment: data.ghn.environment };
          const master = await browserApi<{ provinces: PlaceOption[]; message: string }>("/logistics/admin/ghn/provinces", { method: "POST", body: JSON.stringify(credentials) });
          setGhnProvinces(master.provinces);
          if (data.ghn.originProvince) {
            const wards = await browserApi<PlaceOption[]>("/logistics/admin/ghn/wards", { method: "POST", body: JSON.stringify({ ...credentials, provinceId: data.ghn.originProvince.id }) });
            setGhnWards(wards);
          }
        } catch (error) { setGhnNotice({ kind: "error", text: `Đã tải cấu hình, nhưng chưa kiểm tra lại được GHN: ${messageOf(error)}` }); }
      }
    } catch (error) {
      setPageError(messageOf(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => { void loadSettings(); }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!settings) return;
    let active = true;
    browserApi<FallbackProvince[]>(`/logistics/addresses/provinces?format=${fallbackFormat}`, { cache: "no-store" })
      .then((items) => { if (active) setFallbackProvinces(items); })
      .catch(() => { if (active) setFallbackProvinces([]); });
    return () => { active = false; };
  }, [fallbackFormat, settings]);

  async function saveFallbackFees(next = fallbackFees) {
    setFallbackBusy(true); setFallbackNotice(null);
    try {
      const result = await browserApi<LogisticsSettings>("/logistics/admin/shipping-fallback-fees", {
        method: "PATCH", body: JSON.stringify({ fees: next }),
      });
      setSettings(result); setFallbackFees(result.shippingFallbackFees ?? []);
      setFallbackNotice({ kind: "success", text: "Phí giao hàng dự phòng đã được lưu." });
    } catch (error) { setFallbackNotice({ kind: "error", text: messageOf(error) }); }
    finally { setFallbackBusy(false); }
  }

  function addFallbackFee() {
    const province = fallbackProvinces.find((item) => item.id === fallbackProvinceCode);
    const fee = Number(fallbackFee);
    if (!province || !Number.isSafeInteger(fee) || fee < 1 || fee > 5_000_000) {
      setFallbackNotice({ kind: "error", text: "Hãy chọn tỉnh/thành và nhập phí từ 1 đến 5.000.000đ." }); return;
    }
    if (fallbackFees.some((item) => item.addressFormat === fallbackFormat && item.provinceCode === province.id)) {
      setFallbackNotice({ kind: "error", text: "Tỉnh/thành này đã có mức phí cho cấu trúc địa chỉ đã chọn." }); return;
    }
    setFallbackFees((current) => [...current, { addressFormat: fallbackFormat, provinceCode: province.id, provinceName: province.name, fee }]);
    setFallbackProvinceCode(""); setFallbackFee(""); setFallbackNotice(null);
  }

  function currentGhnCredentials(): GhnCredentials {
    return { token: ghnToken.trim() || undefined, shopId: ghnShopId.trim() || undefined, environment: ghnEnvironment };
  }

  async function testVietmap() {
    setVietmapBusy("test"); setVietmapNotice(null);
    try {
      const result = await browserApi<{ message: string }>("/logistics/admin/vietmap/test", { method: "POST", body: JSON.stringify(vietmapKey.trim() ? { apiKey: vietmapKey.trim() } : {}) });
      setVietmapNotice({ kind: "success", text: result.message });
    } catch (error) { setVietmapNotice({ kind: "error", text: messageOf(error) }); }
    finally { setVietmapBusy(""); }
  }

  async function saveVietmap() {
    setVietmapBusy("save"); setVietmapNotice(null);
    try {
      const result = await browserApi<LogisticsSettings>("/logistics/admin/vietmap", { method: "PATCH", body: JSON.stringify({ apiKey: vietmapKey }) });
      setSettings(result); setVietmapKey(""); setVietmapNotice({ kind: "success", text: "VietMap đã xác thực kết nối. API key được lưu an toàn." });
    } catch (error) { setVietmapNotice({ kind: "error", text: messageOf(error) }); }
    finally { setVietmapBusy(""); }
  }

  async function disconnectVietmap() {
    if (!window.confirm("Ngắt kết nối VietMap? Key đã lưu sẽ bị xóa.")) return;
    setVietmapBusy("remove"); setVietmapNotice(null);
    try {
      const result = await browserApi<LogisticsSettings>("/logistics/admin/vietmap", { method: "DELETE" });
      setSettings(result); setVietmapNotice({ kind: "success", text: "Đã ngắt kết nối VietMap." });
    } catch (error) { setVietmapNotice({ kind: "error", text: messageOf(error) }); }
    finally { setVietmapBusy(""); }
  }

  async function testGhn() {
    setGhnBusy("test"); setGhnNotice(null);
    try {
      const result = await browserApi<{ success: boolean; message: string; provinces: PlaceOption[] }>("/logistics/admin/ghn/test", { method: "POST", body: JSON.stringify(currentGhnCredentials()) });
      setGhnProvinces(result.provinces);
      const savedProvince = settings?.ghn.originProvince;
      if (savedProvince && result.provinces.some((item) => item.id === savedProvince.id)) setOriginProvinceId(String(savedProvince.id));
      setGhnNotice({ kind: "success", text: `${result.message} Đã tải ${result.provinces.length} tỉnh/thành để chọn điểm lấy hàng.` });
    } catch (error) { setGhnNotice({ kind: "error", text: messageOf(error) }); }
    finally { setGhnBusy(""); }
  }

  async function selectOriginProvince(value: string) {
    setOriginProvinceId(value); setOriginWardId(""); setGhnWards([]); setGhnNotice(null);
    if (!value) return;
    setGhnBusy("wards");
    try {
      const wards = await browserApi<PlaceOption[]>("/logistics/admin/ghn/wards", { method: "POST", body: JSON.stringify({ ...currentGhnCredentials(), provinceId: Number(value) }) });
      setGhnWards(wards);
    } catch (error) { setGhnNotice({ kind: "error", text: messageOf(error) }); }
    finally { setGhnBusy(""); }
  }

  async function saveGhn() {
    const province = ghnProvinces.find((item) => String(item.id) === originProvinceId);
    const ward = ghnWards.find((item) => String(item.id) === originWardId);
    if (!province || !ward) { setGhnNotice({ kind: "error", text: "Hãy chọn đầy đủ tỉnh/thành và phường/xã lấy hàng." }); return; }
    setGhnBusy("save"); setGhnNotice(null);
    try {
      const result = await browserApi<LogisticsSettings>("/logistics/admin/ghn", {
        method: "PATCH",
        body: JSON.stringify({ ...currentGhnCredentials(), shopId: ghnShopId.trim(), originProvinceId: province.id, originProvinceName: province.name, originWardId: ward.id, originWardName: ward.name }),
      });
      setSettings(result); setGhnToken(""); setGhnNotice({ kind: "success", text: "GHN đã xác thực Token, Shop ID và địa chỉ lấy hàng. Cấu hình đã được lưu." });
    } catch (error) { setGhnNotice({ kind: "error", text: messageOf(error) }); }
    finally { setGhnBusy(""); }
  }

  async function disconnectGhn() {
    if (!window.confirm("Ngắt kết nối GHN? Token và địa chỉ lấy hàng đã lưu sẽ bị xóa.")) return;
    setGhnBusy("remove"); setGhnNotice(null);
    try {
      const result = await browserApi<LogisticsSettings>("/logistics/admin/ghn", { method: "DELETE" });
      setSettings(result); setGhnToken(""); setGhnShopId(""); setGhnProvinces([]); setGhnWards([]); setOriginProvinceId(""); setOriginWardId("");
      setGhnNotice({ kind: "success", text: "Đã ngắt kết nối GHN." });
    } catch (error) { setGhnNotice({ kind: "error", text: messageOf(error) }); }
    finally { setGhnBusy(""); }
  }

  async function createGhnWebhookSecret() {
    if (settings?.ghn.webhookSecretSet && !window.confirm("Tạo secret mới sẽ làm secret đang dùng mất hiệu lực. Hãy cập nhật header trong GHN Portal ngay sau khi tạo. Tiếp tục?")) return;
    setGhnWebhookBusy(true); setGhnNotice(null); setGhnWebhookSecret("");
    try {
      const result = await browserApi<{ secret: string; message: string }>("/logistics/admin/ghn/webhook-secret", { method: "POST" });
      setGhnWebhookSecret(result.secret);
      setSettings((current) => current ? { ...current, ghn: { ...current.ghn, webhookSecretSet: true } } : current);
      setGhnNotice({ kind: "success", text: result.message });
    } catch (error) { setGhnNotice({ kind: "error", text: messageOf(error) }); }
    finally { setGhnWebhookBusy(false); }
  }

  async function testAhamove() {
    setAhaBusy("test"); setAhaNotice(null);
    try {
      const result = await browserApi<{ message: string; environment: string; cityCount: number }>("/logistics/admin/ahamove/test", {
        method: "POST", body: JSON.stringify({ apiKey: aha.apiKey || undefined, mobile: aha.mobile, apiDomain: aha.apiDomain }),
      });
      setAhaNotice({ kind: "success", text: `${result.message} Môi trường ${result.environment === "STAGING" ? "Sandbox" : "Production"}; ${result.cityCount} khu vực.` });
    } catch (error) { setAhaNotice({ kind: "error", text: messageOf(error) }); }
    finally { setAhaBusy(""); }
  }

  async function saveAhamove() {
    if (!aha.pickupLat.trim() || !aha.pickupLng.trim() || !Number.isFinite(Number(aha.pickupLat)) || !Number.isFinite(Number(aha.pickupLng))) {
      setAhaNotice({ kind: "error", text: "Hãy nhập đầy đủ vĩ độ và kinh độ điểm lấy hàng trước khi lưu." });
      return;
    }
    setAhaBusy("save"); setAhaNotice(null);
    try {
      const result = await browserApi<LogisticsSettings["ahamove"]>("/logistics/admin/ahamove", {
        method: "PATCH", body: JSON.stringify({ ...aha, apiKey: aha.apiKey || undefined,
          pickupLat: Number(aha.pickupLat), pickupLng: Number(aha.pickupLng) }),
      });
      setSettings((current) => current ? { ...current, ahamove: result } : current);
      setAha((current) => ({ ...current, apiKey: "" }));
      setAhaNotice({ kind: "success", text: "Ahamove đã xác thực thành công. API key được mã hóa và lưu trên server." });
    } catch (error) { setAhaNotice({ kind: "error", text: messageOf(error) }); }
    finally { setAhaBusy(""); }
  }

  async function disconnectAhamove() {
    if (!window.confirm("Ngắt kết nối Ahamove? Các vận đơn cũ sẽ còn dữ liệu trong Admin nhưng không thể đồng bộ thêm.")) return;
    setAhaBusy("remove"); setAhaNotice(null);
    try {
      const result = await browserApi<LogisticsSettings["ahamove"]>("/logistics/admin/ahamove", { method: "DELETE" });
      setSettings((current) => current ? { ...current, ahamove: result } : current);
      setAha((current) => ({ ...current, apiKey: "", mobile: "", partnerId: "", registeredName: "",
        pickupName: "", pickupMobile: "", pickupAddress: "", pickupLat: "", pickupLng: "" }));
      setAhaNotice({ kind: "success", text: "Đã ngắt kết nối Ahamove." });
    } catch (error) { setAhaNotice({ kind: "error", text: messageOf(error) }); }
    finally { setAhaBusy(""); }
  }

  async function createAhamoveWebhookSecret() {
    if (settings?.ahamove.webhookSecretSet && !window.confirm("Tạo secret mới sẽ làm secret hiện tại mất hiệu lực. Hãy cập nhật header trong Ahamove Portal ngay sau khi tạo. Tiếp tục?")) return;
    setAhaWebhookBusy(true); setAhaNotice(null); setAhaWebhookSecret("");
    try {
      const result = await browserApi<{ secret: string; headerName: string; message: string }>("/logistics/admin/ahamove/webhook-secret", { method: "POST" });
      setAhaWebhookSecret(result.secret);
      setSettings((current) => current ? { ...current, ahamove: { ...current.ahamove, webhookSecretSet: true, webhookHeaderName: result.headerName } } : current);
      setAhaNotice({ kind: "success", text: result.message });
    } catch (error) { setAhaNotice({ kind: "error", text: messageOf(error) }); }
    finally { setAhaWebhookBusy(false); }
  }

  async function copyAhamoveWebhookValue(key: "url" | "header" | "secret", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setAhaWebhookCopied(key);
      window.setTimeout(() => setAhaWebhookCopied(""), 1800);
    } catch { setAhaNotice({ kind: "error", text: "Không thể sao chép tự động. Hãy chọn và sao chép nội dung thủ công." }); }
  }

  const settingsReady = Boolean(settings);

  useEffect(() => {
    if (!settingsReady) return;
    const target = document.getElementById(window.location.hash.slice(1));
    if (target instanceof HTMLDetailsElement) target.open = true;
  }, [settingsReady]);

  const ghnReady = Boolean(settings?.ghn.readyForRates);

  return (
    <>
      {pageError && <p role="alert" className="mb-5 rounded-[2px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Không tải được cấu hình vận chuyển: {pageError} <button type="button" onClick={() => void loadSettings()} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button></p>}
      {loading && !settings && <AdminLoadingPanel rows={4} />}
      {settings && <>
        <details id="vietmap" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 flex-1 items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-indigo-50 text-indigo-700"><MapPinned className="h-5 w-5" /></span><span className="min-w-0"><span className="block font-semibold text-slate-900">VietMap · Gợi ý địa chỉ</span><span className="mt-1 block text-sm leading-6 text-slate-600">Kiểm tra và lưu API key VietMap trên demo. Key chỉ được xử lý ở backend và được mã hóa khi lưu.</span></span></span>
            <Status ready={Boolean(settings?.vietmap.configured)}>{settings?.vietmap.configured ? "Đã lưu API key" : "Chưa kết nối"}</Status>
            <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <label className="text-sm font-semibold text-slate-700">VietMap API key<input type="password" autoComplete="new-password" value={vietmapKey} onChange={(event) => setVietmapKey(event.target.value)} placeholder={settings?.vietmap.configured ? "Đã lưu key — nhập key mới để thay đổi" : "Nhập API key dịch vụ VietMap Maps API"} className={inputClass} /></label>
            <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void testVietmap()} disabled={Boolean(vietmapBusy) || (!vietmapKey.trim() && !settings?.vietmap.configured)} className={secondaryButton}>{vietmapBusy === "test" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}Kiểm tra kết nối</button><button type="button" onClick={() => void saveVietmap()} disabled={Boolean(vietmapBusy) || !vietmapKey.trim()} className={primaryButton}>{vietmapBusy === "save" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{vietmapBusy === "save" ? "Đang lưu..." : "Lưu cấu hình"}</button>{settings?.vietmap.configured && <button type="button" onClick={() => void disconnectVietmap()} disabled={Boolean(vietmapBusy)} className={secondaryButton}><Unplug className="h-4 w-4" />Ngắt kết nối</button>}</div>
          </div>
          <p className="mt-2 text-xs text-slate-500">Nút Lưu sẽ kiểm tra key trước khi ghi vào hệ thống. Để trống ô key đã lưu nếu chỉ muốn kiểm tra lại kết nối.</p>
          <NoticeBox notice={vietmapNotice} />
          <IntegrationGuide
            steps={["Đăng nhập VietMap Console, mở Consumers → Detail của dự án và lấy Services key.", "Bật quyền Autocomplete API v4 cho key; nếu giới hạn IP, cho phép IP máy chủ gọi API.", "Nhập key vào biểu mẫu, bấm Kiểm tra kết nối, sau đó Lưu cấu hình."]}
            links={[{ label: "Mở VietMap Console", href: "https://maps.vietmap.vn/console-v2/" }, { label: "Hướng dẫn quản lý API key", href: "https://maps.vietmap.vn/docs/vi/map-api/console/manage-api-key/" }]}
            note="Dùng Services key cho API địa chỉ, không dùng Tilemap key. Console có báo cáo lượt sử dụng và giới hạn quyền của từng key."
          />
        </details>
        <details id="shipping-fallback" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-amber-50 text-amber-700"><Truck className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Phí giao hàng dự phòng theo tỉnh</span><span className="mt-1 block text-sm leading-6 text-slate-600">Chỉ hiển thị khi không có báo giá trực tiếp; đơn sẽ chờ Admin chọn hãng và tạo vận đơn.</span></span>
            <Status ready={fallbackFees.length > 0}>{fallbackFees.length ? `Đã cấu hình ${fallbackFees.length} tỉnh` : "Chưa cấu hình"}</Status>
            <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="rounded-[2px] border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-900">Khách sẽ thấy rõ đây là mức phí dự phòng và thanh toán theo tổng tiền hiển thị. PNTECH tự xử lý chênh lệch phí thực tế; không thu thêm sau khi khách thanh toán VNPay.</div>
          <div className="mt-4 grid gap-3 md:grid-cols-[170px_minmax(0,1fr)_180px_auto] md:items-end">
            <label className="text-sm font-semibold text-slate-700">Cấu trúc địa chỉ<select value={fallbackFormat} onChange={(event) => { setFallbackFormat(event.target.value as "CURRENT" | "LEGACY"); setFallbackProvinceCode(""); }} className={inputClass}><option value="CURRENT">Hiện hành</option><option value="LEGACY">Trước sáp nhập</option></select></label>
            <label className="text-sm font-semibold text-slate-700">Tỉnh / thành<select value={fallbackProvinceCode} onChange={(event) => setFallbackProvinceCode(event.target.value)} className={inputClass}><option value="">{fallbackProvinces.length ? "Chọn tỉnh/thành" : "Chưa tải được danh sách"}</option>{fallbackProvinces.map((province) => <option key={province.id} value={province.id}>{province.name}</option>)}</select>{fallbackProvinces.length === 0 ? <span className="mt-1 block text-xs font-normal text-amber-800">Danh sách lấy từ danh mục GHN. Hãy kết nối và kiểm tra GHN trước.</span> : null}</label>
            <label className="text-sm font-semibold text-slate-700">Phí dự phòng (₫)<input type="text" inputMode="numeric" value={fallbackFee ? new Intl.NumberFormat("vi-VN").format(Number(fallbackFee)) : ""} onChange={(event) => setFallbackFee(event.target.value.replace(/\D/g, ""))} placeholder="Ví dụ: 35.000" className={inputClass} /></label>
            <button type="button" onClick={addFallbackFee} className={secondaryButton}><PackageCheck className="h-4 w-4" />Thêm tỉnh</button>
          </div>
          {fallbackFees.length > 0 && <div className="mt-4 overflow-x-auto rounded-[2px] border border-slate-200"><table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Tỉnh / thành</th><th className="px-3 py-2">Địa chỉ</th><th className="px-3 py-2 text-right">Phí dự phòng</th><th className="w-12 px-3 py-2"><span className="sr-only">Thao tác</span></th></tr></thead><tbody className="divide-y divide-slate-100">{fallbackFees.map((item, index) => <tr key={`${item.addressFormat}:${item.provinceCode}`}><td className="px-3 py-2.5 font-semibold text-slate-800">{item.provinceName}</td><td className="px-3 py-2.5 text-slate-600">{item.addressFormat === "CURRENT" ? "Hiện hành" : "Trước sáp nhập"}</td><td className="px-3 py-2.5 text-right font-semibold">{money(item.fee)}</td><td className="px-3 py-2.5 text-right"><button type="button" aria-label={`Xóa phí dự phòng ${item.provinceName}`} onClick={() => setFallbackFees((current) => current.filter((_, rowIndex) => rowIndex !== index))} className="cursor-pointer text-slate-500 hover:text-red-700">×</button></td></tr>)}</tbody></table></div>}
          <div className="mt-4 flex flex-wrap items-center gap-2"><button type="button" onClick={() => void saveFallbackFees()} disabled={fallbackBusy} className={primaryButton}>{fallbackBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{fallbackBusy ? "Đang lưu..." : "Lưu phí dự phòng"}</button><span className="text-xs text-slate-500">Áp dụng riêng cho từng tỉnh và cấu trúc địa chỉ.</span></div>
          <NoticeBox notice={fallbackNotice} />
        </details>
        <details id="ghn" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 flex-1 items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-orange-50 text-orange-700"><PackageCheck className="h-5 w-5" /></span><span className="min-w-0"><span className="block font-semibold text-slate-900">GHN · Đơn vị vận chuyển</span><span className="mt-1 block text-sm leading-6 text-slate-600">Kiểm tra và lưu thông tin GHN để chuẩn bị báo phí vận chuyển. Điểm lấy hàng để tính phí hiện lấy từ địa chỉ mặc định trong hồ sơ Shop ID trên GHN.</span></span></span>
            <Status ready={ghnReady}>{ghnReady ? "Đã lưu · đủ điểm lấy hàng" : settings?.ghn.configured ? "Đã lưu · thiếu điểm lấy hàng" : "Chưa kết nối"}</Status>
            <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm font-semibold text-slate-700">Môi trường<select value={ghnEnvironment} onChange={(event) => { setGhnEnvironment(event.target.value as GhnCredentials["environment"]); setGhnProvinces([]); setGhnWards([]); setOriginProvinceId(""); setOriginWardId(""); setGhnNotice(null); }} className={inputClass}><option value="STAGING">Sandbox / Staging</option><option value="PRODUCTION">Production</option></select></label>
            <label className="text-sm font-semibold text-slate-700">GHN Shop ID<input inputMode="numeric" value={ghnShopId} onChange={(event) => setGhnShopId(event.target.value)} placeholder="Ví dụ: 123456" className={inputClass} /></label>
            <label className="text-sm font-semibold text-slate-700 md:col-span-2">GHN Token<input type="password" autoComplete="new-password" value={ghnToken} onChange={(event) => setGhnToken(event.target.value)} placeholder={settings?.ghn.configured ? "Đã lưu token — nhập token mới để thay đổi" : "Nhập token do GHN cấp"} className={inputClass} /></label>
          </div>
          <div className="mt-5 rounded-[2px] border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-900">Địa chỉ kho lấy hàng</h3><p className="mt-1 text-xs leading-5 text-slate-500">Tải danh mục địa chỉ GHN trước, sau đó chọn đúng tỉnh/thành và phường/xã của kho gửi hàng.</p></div><button type="button" onClick={() => void testGhn()} disabled={Boolean(ghnBusy) || (!ghnShopId.trim() && !settings?.ghn.shopId)} className={secondaryButton}>{ghnBusy === "test" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}Kiểm tra GHN & tải địa chỉ</button></div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">Tỉnh / thành phố<select value={originProvinceId} onChange={(event) => void selectOriginProvince(event.target.value)} disabled={!ghnProvinces.length || Boolean(ghnBusy)} className={inputClass}><option value="">{ghnProvinces.length ? "Chọn tỉnh / thành phố" : "Kiểm tra GHN để tải danh sách"}</option>{ghnProvinces.map((province) => <option key={province.id} value={province.id}>{province.name}</option>)}</select></label>
              <label className="text-sm font-semibold text-slate-700">Phường / xã<select value={originWardId} onChange={(event) => setOriginWardId(event.target.value)} disabled={!originProvinceId || !ghnWards.length || Boolean(ghnBusy)} className={inputClass}><option value="">{ghnBusy === "wards" ? "Đang tải phường / xã..." : "Chọn phường / xã lấy hàng"}</option>{ghnWards.map((ward) => <option key={ward.id} value={ward.id}>{ward.name}</option>)}</select></label>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2"><button type="button" onClick={() => void saveGhn()} disabled={Boolean(ghnBusy) || !ghnShopId.trim() || !originProvinceId || !originWardId} className={primaryButton}>{ghnBusy === "save" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{ghnBusy === "save" ? "Đang lưu..." : "Lưu cấu hình"}</button>{settings?.ghn.configured && <button type="button" onClick={() => void disconnectGhn()} disabled={Boolean(ghnBusy)} className={secondaryButton}><Unplug className="h-4 w-4" />Ngắt kết nối</button>}</div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Token được mã hóa khi lưu. Tỉnh/thành và phường/xã bên trên dùng để đối chiếu kho; hãy kiểm tra địa chỉ mặc định của Shop ID trên GHN vì GHN dùng địa chỉ đó làm điểm lấy hàng khi báo phí.</p>
          <div className="mt-5 rounded-[2px] border border-blue-200 bg-blue-50/60 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-900">Webhook cập nhật trạng thái vận đơn</h3><p className="mt-1 text-xs leading-5 text-slate-600">Dán URL và header xác thực này vào cấu hình callback trên GHN Developer Portal. Backend chỉ cập nhật vận đơn GHN khớp Shop ID, mã vận đơn và môi trường đang lưu.</p></div><Status ready={Boolean(settings.ghn.webhookSecretSet)}>{settings.ghn.webhookSecretSet ? "Webhook đã có secret" : "Chưa tạo secret"}</Status></div>
            <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]"><label className="text-xs font-semibold text-slate-700">Webhook URL<input readOnly value={settings.ghn.webhookUrl} className={`${inputClass} mt-1 font-mono text-xs`} /></label><button type="button" onClick={() => { void navigator.clipboard.writeText(settings.ghn.webhookUrl).then(() => { setGhnWebhookCopied(true); window.setTimeout(() => setGhnWebhookCopied(false), 1800); }); }} className={`${secondaryButton} self-end`}>{ghnWebhookCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{ghnWebhookCopied ? "Đã sao chép" : "Sao chép URL"}</button></div>
            <p className="mt-3 text-xs text-slate-600">Header tùy chỉnh: <code className="rounded bg-white px-1.5 py-0.5 font-mono">X-VNX-GHN-Secret</code>. Tạo secret bên dưới rồi nhập đúng giá trị này ở GHN.</p>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void createGhnWebhookSecret()} disabled={ghnWebhookBusy} className={secondaryButton}>{ghnWebhookBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}{ghnWebhookBusy ? "Đang tạo..." : settings.ghn.webhookSecretSet ? "Tạo lại secret" : "Tạo secret webhook"}</button></div>
            {ghnWebhookSecret && <label className="mt-3 block text-xs font-semibold text-slate-700">Secret mới · chỉ hiển thị lần này<input readOnly value={ghnWebhookSecret} onFocus={(event) => event.currentTarget.select()} className={`${inputClass} mt-1 font-mono text-xs`} /></label>}
          </div>
          <NoticeBox notice={ghnNotice} />
          <IntegrationGuide
            steps={["Đăng nhập GHN Developer Portal đúng môi trường, vào Quản lý token để lấy Token API và Shop ID của cửa hàng.", "Nhập cấu hình GHN tại đây và lưu. Tạo secret webhook, sau đó sao chép URL và secret sang cấu hình webhook/callback của GHN.", "Trong GHN, đăng ký POST callback trạng thái đơn; thêm custom header X-VNX-GHN-Secret với secret vừa tạo. Gửi thử callback rồi kiểm tra mã vận đơn và trạng thái ở chi tiết đơn Admin."]}
            links={[{ label: "Mở GHN quản lý đơn", href: ghnEnvironment === "STAGING" ? "https://5sao.ghn.dev/" : "https://khachhang.ghn.vn/" }, { label: "Mở GHN Developer Portal", href: ghnEnvironment === "STAGING" ? "https://developer.ghn.dev/" : "https://developer.ghn.vn/" }, { label: "Hướng dẫn lấy Token", href: "https://developer.ghn.vn/vi/docs/token/get-token" }]}
            note="Token và Shop ID phải thuộc cùng môi trường. GHN callback dùng POST JSON; các event trạng thái được xử lý idempotent bằng cách ghi trạng thái mới cho vận đơn hiện có. Secret được mã hóa trong database, không trả lại khi tải trang."
          />
        </details>
        <details id="ahamove" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 flex-1 items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-emerald-50 text-emerald-700"><Bike className="h-5 w-5" /></span><span className="min-w-0"><span className="block font-semibold text-slate-900">Ahamove · Giao hàng nội thành</span><span className="mt-1 block text-sm leading-6 text-slate-600">Báo phí tại checkout, tạo vận đơn từ Admin và nhận cập nhật trạng thái qua webhook.</span></span></span>
            <Status ready={Boolean(settings?.ahamove.readyForBooking)}>{settings?.ahamove.readyForBooking ? "Đã lưu · đủ điểm lấy hàng" : settings?.ahamove.configured ? "Đã lưu · thiếu điểm lấy hàng" : "Chưa kết nối"}</Status>
            <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm font-semibold text-slate-700">Mã đối tác<input value={aha.partnerId} onChange={(e) => setAha({ ...aha, partnerId: e.target.value })} maxLength={100} className={inputClass} /></label>
            <label className="text-sm font-semibold text-slate-700">Tên đăng ký<input value={aha.registeredName} onChange={(e) => setAha({ ...aha, registeredName: e.target.value })} maxLength={150} className={inputClass} /></label>
            <label className="text-sm font-semibold text-slate-700">Số điện thoại tài khoản<input value={aha.mobile} onChange={(e) => setAha({ ...aha, mobile: e.target.value })} placeholder="849xxxxxxxx" className={inputClass} /></label>
            <label className="text-sm font-semibold text-slate-700">API Domain<select value={aha.apiDomain} onChange={(e) => setAha({ ...aha, apiDomain: e.target.value })} className={inputClass}><option value="https://partner-apistg.ahamove.com/v3">Sandbox · partner-apistg</option><option value="https://partner-api.ahamove.com/v3">Production · partner-api</option></select></label>
            <label className="text-sm font-semibold text-slate-700 md:col-span-2 xl:col-span-4">Ahamove API key<input type="password" autoComplete="new-password" value={aha.apiKey} onChange={(e) => setAha({ ...aha, apiKey: e.target.value })} placeholder={settings?.ahamove.configured ? "Đã lưu key — để trống nếu giữ nguyên" : "Nhập API key do Ahamove cấp"} className={inputClass} /></label>
          </div>
          <div className="mt-5 rounded-[2px] border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="text-sm font-bold text-slate-900">Điểm lấy hàng</h3>
            <p className="mt-1 text-xs leading-5 text-slate-600">Ahamove cần địa chỉ chính xác và tọa độ kho để xác định dịch vụ. Lấy vĩ độ/kinh độ từ địa chỉ đã xác minh trên bản đồ.</p>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <label className="text-sm font-semibold text-slate-700">Tên liên hệ<input value={aha.pickupName} onChange={(e) => setAha({ ...aha, pickupName: e.target.value })} className={inputClass} /></label>
              <label className="text-sm font-semibold text-slate-700">Số điện thoại lấy hàng<input value={aha.pickupMobile} onChange={(e) => setAha({ ...aha, pickupMobile: e.target.value })} className={inputClass} /></label>
              <label className="text-sm font-semibold text-slate-700 md:col-span-2">Địa chỉ kho đầy đủ<input value={aha.pickupAddress} onChange={(e) => setAha({ ...aha, pickupAddress: e.target.value })} placeholder="Số nhà, đường, phường/xã, tỉnh/thành" className={inputClass} /></label>
              <label className="text-sm font-semibold text-slate-700">Vĩ độ (lat)<input inputMode="decimal" value={aha.pickupLat} onChange={(e) => setAha({ ...aha, pickupLat: e.target.value })} placeholder="10.769753" className={inputClass} /></label>
              <label className="text-sm font-semibold text-slate-700">Kinh độ (lng)<input inputMode="decimal" value={aha.pickupLng} onChange={(e) => setAha({ ...aha, pickupLng: e.target.value })} placeholder="106.663661" className={inputClass} /></label>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2"><button type="button" disabled={Boolean(ahaBusy) || (!aha.apiKey.trim() && !settings?.ahamove.configured)} onClick={() => void testAhamove()} className={secondaryButton}><ShieldCheck className="h-4 w-4" />Kiểm tra kết nối</button><button type="button" disabled={Boolean(ahaBusy) || (!aha.apiKey.trim() && !settings?.ahamove.configured) || !aha.mobile || !aha.pickupAddress} onClick={() => void saveAhamove()} className={primaryButton}><Save className="h-4 w-4" />Lưu cấu hình</button>{settings?.ahamove.configured && <button type="button" disabled={Boolean(ahaBusy)} onClick={() => void disconnectAhamove()} className={secondaryButton}><Unplug className="h-4 w-4" />Ngắt kết nối</button>}</div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Nút Lưu xác thực tài khoản trước khi lưu. Nếu đã có key, để trống ô API key để giữ nguyên.</p>
          <div className="mt-4 rounded-[2px] border border-blue-200 bg-blue-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-900">Webhook cập nhật trạng thái vận đơn</h3><p className="mt-1 text-xs leading-5 text-slate-600">Tạo secret tại đây, rồi cấu hình URL và custom header trong Ahamove Partner Portal. Khi header hợp lệ, backend xác thực và cập nhật trạng thái trực tiếp từ body callback.</p></div><Status ready={Boolean(settings?.ahamove.webhookSecretSet)}>{settings?.ahamove.webhookSecretSet ? "Đã có secret webhook" : "Chưa tạo secret webhook"}</Status></div>
            <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]"><label className="text-xs font-semibold text-slate-700">Webhook URL<input readOnly value={settings?.ahamove.webhookUrl ?? ""} aria-label="Ahamove webhook URL" className={`${inputClass} mt-1 font-mono text-xs`} /></label><button type="button" disabled={!settings?.ahamove.webhookUrl} onClick={() => void copyAhamoveWebhookValue("url", settings?.ahamove.webhookUrl ?? "")} className={`${secondaryButton} self-end`}>{ahaWebhookCopied === "url" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{ahaWebhookCopied === "url" ? "Đã sao chép URL" : "Sao chép URL"}</button></div>
            <div className="mt-3 grid gap-3 md:grid-cols-2"><label className="text-xs font-semibold text-slate-700">Custom header · Key<input readOnly value={settings?.ahamove.webhookHeaderName ?? "X-VNX-AHAMOVE-SECRET"} className={`${inputClass} mt-1 font-mono text-xs`} /></label><button type="button" onClick={() => void copyAhamoveWebhookValue("header", settings?.ahamove.webhookHeaderName ?? "X-VNX-AHAMOVE-SECRET")} className={`${secondaryButton} self-end`}>{ahaWebhookCopied === "header" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{ahaWebhookCopied === "header" ? "Đã sao chép Key" : "Sao chép Key header"}</button></div>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void createAhamoveWebhookSecret()} disabled={ahaWebhookBusy} className={secondaryButton}>{ahaWebhookBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}{ahaWebhookBusy ? "Đang tạo..." : settings?.ahamove.webhookSecretSet ? "Tạo lại secret" : "Tạo secret webhook"}</button></div>
            {ahaWebhookSecret ? <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]"><label className="text-xs font-semibold text-slate-700">Custom header · Value · chỉ hiển thị lần này<input readOnly value={ahaWebhookSecret} onFocus={(event) => event.currentTarget.select()} className={`${inputClass} mt-1 font-mono text-xs`} /></label><button type="button" onClick={() => void copyAhamoveWebhookValue("secret", ahaWebhookSecret)} className={`${secondaryButton} self-end`}>{ahaWebhookCopied === "secret" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{ahaWebhookCopied === "secret" ? "Đã sao chép secret" : "Sao chép secret"}</button></div> : <p className="mt-2 text-xs leading-5 text-slate-600">Secret đã lưu không thể xem lại. Nếu bị mất, hãy tạo secret mới rồi cập nhật giá trị ở Portal.</p>}
            <p className="mt-3 text-xs leading-5 text-slate-600">Trong Portal chọn Method <b>POST</b>, thêm Header Key/Value ở trên và chọn xác thực bổ sung <b>NONE</b> (backend tự kiểm tra custom header này). Sau khi lưu header mới ở Portal, callback sẽ được xác thực trước khi tin trạng thái trong body.</p>
          </div>
          <NoticeBox notice={ahaNotice} />
          <IntegrationGuide
            steps={["Tại đây tạo secret webhook; sao chép URL, custom header Key và secret Value. Secret chỉ hiển thị một lần.", "Mở Partner Portal đúng môi trường → Tài khoản tích hợp → Cập nhật. Chọn Method POST, dán URL; thêm custom header bằng Key/Value đã cấp, chọn xác thực bổ sung NONE rồi lưu.", "Gửi thử callback từ Portal. Sau khi header hợp lệ, backend đối chiếu _id với mã vận đơn và cập nhật status từ body; nếu xoay secret, cập nhật Portal ngay để tránh callback bị từ chối."]}
            links={[{ label: "Mở Ahamove Partner Portal", href: aha.apiDomain.includes("apistg") ? "https://partnerstg.ahamove.com/v2/records" : "https://partner.ahamove.com/v2/records" }, { label: "Tài khoản tích hợp", href: aha.apiDomain.includes("apistg") ? "https://partnerstg.ahamove.com/v2/api-account" : "https://partner.ahamove.com/v2/api-account" }]}
            note="Webhook dùng endpoint HTTPS công khai và custom header X-VNX-AHAMOVE-SECRET do backend kiểm tra. Header custom là lớp xác thực của callback; mục Authentication trong Portal để NONE vì backend không dùng API-KEY/BASIC-AUTH của Ahamove cho webhook. Trên demo, chỉ dùng cấu hình Sandbox."
          />
        </details>
      </>}
    </>
  );
}
