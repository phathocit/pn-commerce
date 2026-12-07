"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Cpu, Power, PowerOff, Save, Sparkles } from "lucide-react";
import { browserApi } from "@/lib/http/browser-api";

type AiSettings = {
  enabled: boolean;
  provider: "openrouter";
  model: string;
  apiKeySet: boolean;
  managed: boolean;
};

const inputClass = "h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]";

export default function AiSettingsSection() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    browserApi<AiSettings>("/integrations/admin/ai", { cache: "no-store" })
      .then((value) => {
        if (!active) return;
        setSettings(value);
        setModel(value.model);
        setEnabled(value.enabled);
      })
      .catch(() => active && setError("Không tải được cấu hình AI. Hãy thử tải lại trang."));
    return () => { active = false; };
  }, []);

  const save = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      const saved = await browserApi<AiSettings>("/integrations/admin/ai", {
        method: "PATCH",
        body: JSON.stringify({ enabled, provider: "openrouter", model, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }),
      });
      setSettings(saved); setEnabled(saved.enabled); setModel(saved.model); setApiKey("");
      setMessage("Đã lưu cấu hình AI. Thay đổi có hiệu lực ngay.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được cấu hình AI.");
    } finally { setBusy(false); }
  };

  const test = async () => {
    setTesting(true); setError(""); setMessage("");
    try {
      const result = await browserApi<{ success: boolean; model: string; message: string }>("/integrations/admin/ai/test", {
        method: "POST",
        body: JSON.stringify({ provider: "openrouter", model, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }),
      });
      setMessage(`Kết nối thành công · ${result.model}: ${result.message}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không kết nối được OpenRouter.");
    } finally { setTesting(false); }
  };

  return <details className="group mb-5 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
    <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-3 [&::-webkit-details-marker]:hidden">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[2px] bg-violet-50 text-violet-700"><Sparkles size={19} /></span>
        <div><h2 className="font-semibold text-slate-900">Trợ lý AI cho Chat</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Cấu hình OpenRouter cho chat khách hàng. API key được mã hóa trong backend và không gửi lại cho trình duyệt.</p></div>
      </div>
      <span className="flex items-center gap-3"><span className={`rounded-[2px] px-2.5 py-1 text-xs font-semibold ${settings?.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{settings?.enabled ? "AI đang bật" : "AI đang tắt"}</span><ChevronDown size={18} className="text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" /></span>
    </summary>
    <div className="mt-5 border-t border-slate-100 pt-5">
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm font-medium text-slate-700">Provider<input className={`${inputClass} bg-slate-50`} value="OpenRouter" readOnly /></label>
      <label className="grid gap-1.5 text-sm font-medium text-slate-700">Model<input className={inputClass} value={model} onChange={(event) => setModel(event.target.value)} placeholder="nvidia/nemotron-3.5-lightning:free" /></label>
      <label className="grid gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2">OpenRouter API key<input className={inputClass} type="password" autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={settings?.apiKeySet ? "Đã lưu · nhập key mới nếu muốn thay" : "Nhập API key"} /></label>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={enabled} onClick={() => setEnabled((value) => !value)} className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] border px-3 text-sm font-semibold ${enabled ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
        {enabled ? <Power size={15} /> : <PowerOff size={15} />}{enabled ? "Tắt AI" : "Bật AI"}
      </button>
      <button type="button" onClick={() => void test()} disabled={testing || !model.trim() || (!apiKey.trim() && !settings?.apiKeySet)} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
        <Cpu size={15} />{testing ? "Đang kiểm tra…" : "Kiểm tra kết nối"}
      </button>
      <button type="button" onClick={() => void save()} disabled={busy || !model.trim() || (enabled && !apiKey.trim() && !settings?.apiKeySet)} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
        <Save size={15} />{busy ? "Đang lưu…" : "Lưu cấu hình AI"}
      </button>
    </div>
    {message && <p role="status" className="mt-3 flex items-start gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} className="mt-0.5 shrink-0" />{message}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    <p className="mt-3 text-xs leading-5 text-slate-500">Dùng model free để thử nghiệm. Tin nhắn chat của khách được gửi tới OpenRouter khi AI bật. Tắt AI sẽ ngừng trả lời tự động, còn nhân viên vẫn chat bình thường.</p>
    </div>
  </details>;
}
