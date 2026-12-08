"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Copy, ExternalLink, MailCheck, PackageCheck, Power, PowerOff, RefreshCw, Save, ShieldCheck, WalletCards, KeyRound } from "lucide-react";
import { FcGoogle } from "react-icons/fc";
import { FaFacebookF, FaTelegramPlane } from "react-icons/fa";
import { browserApi } from "@/lib/http/browser-api";
import LogisticsSettingsSections from "./logistics-settings";
import { createUuid } from "@/lib/utils/uuid";
import { AdminLoadingPanel } from "@/components/shared/route-skeletons";
import AiSettingsSection from "./ai-settings";

type Settings = {
  lowStockThreshold: number;
  googleClientId: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpFrom: string;
  smtpPasswordSet: boolean;
  smtpVerifiedAt: string | null;
  vnpayEnabled: boolean;
  vnpayConfigured: boolean;
  vnpayTmnCode: string;
  vnpayHashSecretSet: boolean;
  vnpayPaymentUrl: string;
  vnpayReturnUrl: string;
  vnpayIpnUrl: string;
  facebookEnabled: boolean;
  facebookConfigured: boolean;
  facebookPageId: string;
  facebookPageName: string | null;
  facebookPageAccessTokenSet: boolean;
  facebookAppSecretSet: boolean;
  facebookVerifyTokenSet: boolean;
  facebookVerifiedAt: string | null;
  facebookWebhookVerifiedAt: string | null;
  updatedAt: string;
};
type TelegramStatus = {
  configured: boolean;
  enabled: boolean;
  linked: boolean;
  telegramUserId: string | null;
  groupChatId: string | null;
  botUsername: string | null;
  mode: "LONG_POLLING" | "WEBHOOK";
  webhookUrl: string | null;
};
type TelegramTest = {
  botName: string;
  botUsername: string | null;
  groupTitle: string;
  groupChatId: string;
};
type TelegramGroupPairing = { code: string; commandText: string; expiresAt: string };
type TelegramTopicKey = "CONSULTATIONS" | "ORDERS" | "PAYMENTS" | "SHIPPING" | "SYSTEM" | "REVIEWS";
type TelegramNotifications = {
  enabled: boolean;
  preferences: Record<TelegramTopicKey, boolean>;
  topics: Record<TelegramTopicKey, { title: string; ready: boolean }>;
  pendingDeliveries: number;
  failedDeliveries: number;
};
const telegramTopicLabels: Record<TelegramTopicKey, string> = {
  CONSULTATIONS: "Yêu cầu tư vấn", ORDERS: "Đơn hàng mới / sự cố đơn hàng", PAYMENTS: "Thanh toán VNPay",
  SHIPPING: "Vận chuyển", SYSTEM: "Tồn kho và hệ thống", REVIEWS: "Đánh giá sản phẩm",
};
type SmtpTest = { ok: boolean; message: string };

const inputClass = "h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]";
const labelClass = "grid gap-1.5 text-sm font-medium text-slate-700";
const sandboxPaymentUrl = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
const productionPaymentUrl = "https://pay.vnpay.vn/vpcpay.html";
const facebookWebhookUrl = new URL(
  "/api/v1/integrations/facebook/webhook/",
  process.env.NEXT_PUBLIC_SITE_URL || "https://your-domain.example",
).toString();
const guideClass = "mt-4 rounded-[2px] border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600";

function StatusBadge({ children, tone }: { children: string; tone: "green" | "blue" | "amber" | "slate" }) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    blue: "bg-blue-50 text-blue-700 ring-blue-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    slate: "bg-slate-100 text-slate-600 ring-slate-200",
  };
  return <span className={`shrink-0 rounded-[2px] px-2 py-1 text-xs font-medium ring-1 ${tones[tone]}`}>{children}</span>;
}

function withVnpayUrlDefaults(value: Settings): Settings {
  const origin = window.location.origin;
  return {
    ...value,
    vnpayReturnUrl: value.vnpayReturnUrl || `${origin}/thanh-toan/ket-qua/`,
    vnpayIpnUrl: value.vnpayIpnUrl || `${origin}/api/v1/payments/vnpay/ipn`,
  };
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [savedSettings, setSavedSettings] = useState<Settings | null>(null);
  const [telegram, setTelegram] = useState<TelegramStatus | null>(null);
  const [telegramGroupId, setTelegramGroupId] = useState("");
  const [telegramToken, setTelegramToken] = useState("");
  const [telegramMode, setTelegramMode] = useState<TelegramStatus["mode"]>("WEBHOOK");
  const [telegramGroupPairing, setTelegramGroupPairing] = useState<TelegramGroupPairing | null>(null);
  const [telegramGroupPairingBusy, setTelegramGroupPairingBusy] = useState(false);
  const [telegramLinkCode, setTelegramLinkCode] = useState("");
  const [telegramLinkBusy, setTelegramLinkBusy] = useState(false);
  const [telegramTest, setTelegramTest] = useState<TelegramTest | null>(null);
  const [telegramNotifications, setTelegramNotifications] = useState<TelegramNotifications | null>(null);
  const [telegramNotificationDraft, setTelegramNotificationDraft] = useState<Record<TelegramTopicKey, boolean> | null>(null);
  const [telegramNotificationsSaving, setTelegramNotificationsSaving] = useState(false);
  const [telegramRetrying, setTelegramRetrying] = useState(false);
  const [smtpPassword, setSmtpPassword] = useState("");
  const [vnpaySecret, setVnpaySecret] = useState("");
  const [vnpaySaving, setVnpaySaving] = useState(false);
  const [vnpayCheck, setVnpayCheck] = useState<{ ok: boolean; text: string } | null>(null);
  const [facebookPageToken, setFacebookPageToken] = useState("");
  const [facebookAppSecret, setFacebookAppSecret] = useState("");
  const [facebookVerifyToken, setFacebookVerifyToken] = useState("");
  const [facebookTesting, setFacebookTesting] = useState(false);
  const [facebookSaving, setFacebookSaving] = useState(false);
  const [facebookTest, setFacebookTest] = useState<{ ok: boolean; message: string; pageName?: string | null } | null>(null);
  const [smtpTest, setSmtpTest] = useState<SmtpTest | null>(null);
  const [googleSaving, setGoogleSaving] = useState(false);
  const [googleCheck, setGoogleCheck] = useState<{ ok: boolean; text: string } | null>(null);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [stockThresholdSaving, setStockThresholdSaving] = useState(false);
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [telegramTesting, setTelegramTesting] = useState(false);
  const [telegramSaving, setTelegramSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [logisticsRefreshVersion, setLogisticsRefreshVersion] = useState(0);
  const openedHashRef = useRef(false);

  const refresh = async () => {
    setLoading(true);
    setError("");
    setLogisticsRefreshVersion((version) => version + 1);
    try {
      const [nextSettings, nextTelegram, nextTelegramNotifications] = await Promise.all([
        browserApi<Settings>("/integrations/admin/settings", { cache: "no-store" }),
        browserApi<TelegramStatus>("/chat/admin/telegram/link", { cache: "no-store" }),
        browserApi<TelegramNotifications>("/admin/notifications/telegram-settings", { cache: "no-store" }),
      ]);
      const normalizedSettings = withVnpayUrlDefaults(nextSettings);
      setSettings(normalizedSettings);
      setSavedSettings(normalizedSettings);
      setTelegram(nextTelegram);
      setTelegramNotifications(nextTelegramNotifications);
      setTelegramNotificationDraft(nextTelegramNotifications.preferences);
      setTelegramGroupId(nextTelegram.groupChatId ?? "");
      setTelegramMode(nextTelegram.mode);
      setTelegramLinkCode("");
    } catch {
      setError("Không tải được cấu hình tích hợp.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      browserApi<Settings>("/integrations/admin/settings", { cache: "no-store" }),
      browserApi<TelegramStatus>("/chat/admin/telegram/link", { cache: "no-store" }),
      browserApi<TelegramNotifications>("/admin/notifications/telegram-settings", { cache: "no-store" }),
    ])
      .then(([nextSettings, nextTelegram, nextTelegramNotifications]) => {
        if (!active) return;
        const normalizedSettings = withVnpayUrlDefaults(nextSettings);
        setSettings(normalizedSettings);
        setSavedSettings(normalizedSettings);
        setTelegram(nextTelegram);
        setTelegramNotifications(nextTelegramNotifications);
        setTelegramNotificationDraft(nextTelegramNotifications.preferences);
        setTelegramGroupId(nextTelegram.groupChatId ?? "");
        setTelegramMode(nextTelegram.mode);
      })
      .catch(() => { if (active) setError("Không tải được cấu hình tích hợp."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((current) => current ? { ...current, [key]: value } : current);
  };

  const testGoogleClientId = () => {
    const clientId = settings?.googleClientId.trim() ?? "";
    const ok = /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(clientId);
    setGoogleCheck({
      ok,
      text: ok
        ? "Client ID đúng định dạng. Đăng nhập OAuth cần được xác nhận bằng cách thử đăng nhập trên domain này."
        : "Client ID chưa đúng định dạng, cần kết thúc bằng .apps.googleusercontent.com.",
    });
  };

  const saveGoogle = async () => {
    if (!settings) return;
    setGoogleSaving(true); setError(""); setNotice("");
    try {
      const saved = await browserApi<Settings>("/integrations/admin/settings", {
        method: "PATCH", body: JSON.stringify({ googleClientId: settings.googleClientId.trim() }),
      });
      setSettings((current) => current ? { ...current, googleClientId: saved.googleClientId, updatedAt: saved.updatedAt } : saved);
      setSavedSettings((current) => current ? { ...current, googleClientId: saved.googleClientId, updatedAt: saved.updatedAt } : current);
      setNotice("Đã lưu cấu hình Google Login.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được cấu hình.");
    } finally { setGoogleSaving(false); }
  };

  const saveStockThreshold = async () => {
    if (!settings || !Number.isInteger(settings.lowStockThreshold) || settings.lowStockThreshold < 1 || settings.lowStockThreshold > 10000) {
      setError("Ngưỡng tồn kho phải là số nguyên từ 1 đến 10.000.");
      return;
    }
    setStockThresholdSaving(true); setError(""); setNotice("");
    try {
      const saved = await browserApi<Settings>("/integrations/admin/settings", {
        method: "PATCH", body: JSON.stringify({ lowStockThreshold: settings.lowStockThreshold }),
      });
      setSettings((current) => current ? { ...current, lowStockThreshold: saved.lowStockThreshold, updatedAt: saved.updatedAt } : saved);
      setSavedSettings((current) => current ? { ...current, lowStockThreshold: saved.lowStockThreshold, updatedAt: saved.updatedAt } : saved);
      setNotice("Đã lưu ngưỡng cảnh báo tồn kho.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được ngưỡng tồn kho.");
    } finally { setStockThresholdSaving(false); }
  };

  const checkVnpay = () => {
    if (!settings) return;
    const complete = /^[A-Za-z0-9]{8}$/.test(settings.vnpayTmnCode.trim()) && (vnpaySecret.trim().length > 0 || settings.vnpayHashSecretSet) && settings.vnpayReturnUrl.startsWith("https://") && settings.vnpayIpnUrl.startsWith("https://");
    setVnpayCheck({
      ok: complete,
      text: complete
        ? "Các trường bắt buộc có vẻ đầy đủ. Đây chỉ là kiểm tra định dạng; cần tạo giao dịch Sandbox để xác nhận Terminal ID và Secret với VNPay."
        : "Cần Terminal ID 8 ký tự, Hash Secret và cả Return URL/IPN URL HTTPS công khai.",
    });
  };

  const saveVnpay = async () => {
    if (!settings) return;
    setVnpaySaving(true); setError(""); setNotice("");
    try {
      const saved = await browserApi<Settings>("/integrations/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          vnpayEnabled: settings.vnpayEnabled,
          vnpayTmnCode: settings.vnpayTmnCode.trim(),
          ...(vnpaySecret.trim() ? { vnpayHashSecret: vnpaySecret.trim() } : {}),
          vnpayPaymentUrl: settings.vnpayPaymentUrl,
          vnpayReturnUrl: settings.vnpayReturnUrl.trim(),
          vnpayIpnUrl: settings.vnpayIpnUrl.trim(),
        }),
      });
      setSettings((current) => current ? { ...current, ...saved } : saved);
      setSavedSettings((current) => current ? { ...current, ...saved } : saved);
      setVnpaySecret(""); setVnpayCheck(null);
      setNotice("Đã lưu cấu hình VNPay.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được cấu hình VNPay.");
    } finally { setVnpaySaving(false); }
  };

  const testFacebook = async () => {
    if (!settings) return;
    setFacebookTesting(true); setFacebookTest(null); setError(""); setNotice("");
    try {
      const result = await browserApi<{ success: boolean; pageId: string; pageName: string | null; message: string }>("/integrations/admin/test-facebook", {
        method: "POST",
        timeoutMs: 15_000,
        body: JSON.stringify({
          facebookPageId: settings.facebookPageId.trim(),
          ...(facebookPageToken.trim() ? { facebookPageAccessToken: facebookPageToken.trim() } : {}),
        }),
      });
      setFacebookTest({ ok: true, message: result.message, pageName: result.pageName });
      update("facebookPageId", result.pageId);
    } catch (cause) {
      setFacebookTest({ ok: false, message: cause instanceof Error ? cause.message : "Không xác thực được Facebook Page." });
    } finally { setFacebookTesting(false); }
  };

  const saveFacebook = async () => {
    if (!settings) return;
    setFacebookSaving(true); setFacebookTest(null); setError(""); setNotice("");
    try {
      const saved = await browserApi<Partial<Settings>>("/integrations/admin/facebook", {
        method: "PATCH",
        timeoutMs: 15_000,
        body: JSON.stringify({
          facebookPageId: settings.facebookPageId.trim(),
          ...(facebookPageToken.trim() ? { facebookPageAccessToken: facebookPageToken.trim() } : {}),
          ...(facebookAppSecret.trim() ? { facebookAppSecret: facebookAppSecret.trim() } : {}),
          ...(facebookVerifyToken.trim() ? { facebookVerifyToken: facebookVerifyToken.trim() } : {}),
        }),
      });
      setSettings((current) => current ? { ...current, ...saved } : current);
      setSavedSettings((current) => current ? { ...current, ...saved } : current);
      setFacebookPageToken(""); setFacebookAppSecret(""); setFacebookVerifyToken("");
      setFacebookTest({ ok: true, message: "Đã xác thực Page và lưu bí mật. Callback URL đã sẵn sàng để Meta xác minh." });
      setNotice("Đã lưu cấu hình Facebook Messenger. Hãy xác minh callback URL trong Meta Developers.");
    } catch (cause) {
      setFacebookTest({ ok: false, message: cause instanceof Error ? cause.message : "Không lưu được cấu hình Facebook Messenger." });
    } finally { setFacebookSaving(false); }
  };

  const disconnectFacebook = async () => {
    if (!window.confirm("Ngắt cấu hình Facebook Messenger và xóa các token đã lưu?")) return;
    setFacebookSaving(true); setError(""); setNotice("");
    try {
      const cleared = await browserApi<Partial<Settings>>("/integrations/admin/facebook", { method: "DELETE" });
      setSettings((current) => current ? { ...current, ...cleared } : current);
      setSavedSettings((current) => current ? { ...current, ...cleared } : current);
      setFacebookPageToken(""); setFacebookAppSecret(""); setFacebookVerifyToken(""); setFacebookTest(null);
      setNotice("Đã ngắt cấu hình Facebook Messenger và xóa bí mật đã lưu.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không ngắt được Facebook Messenger.");
    } finally { setFacebookSaving(false); }
  };

  const generateFacebookVerifyToken = () => {
    const token = createUuid().replaceAll("-", "") + createUuid().replaceAll("-", "");
    setFacebookVerifyToken(token);
    setFacebookTest(null);
  };

  const saveSmtp = async () => {
    if (!settings) return;
    setSmtpSaving(true); setError(""); setNotice("");
    try {
      const saved = await browserApi<Settings>("/integrations/admin/settings", {
        method: "PATCH", body: JSON.stringify({
          smtpHost: settings.smtpHost,
          smtpPort: Number(settings.smtpPort),
          smtpSecure: settings.smtpSecure,
          smtpUser: settings.smtpUser,
          smtpFrom: settings.smtpFrom,
          ...(smtpPassword ? { smtpPassword } : {}),
        }),
      });
      setSettings((current) => current ? {
        ...current,
        smtpHost: saved.smtpHost,
        smtpPort: saved.smtpPort,
        smtpSecure: saved.smtpSecure,
        smtpUser: saved.smtpUser,
        smtpFrom: saved.smtpFrom,
        smtpPasswordSet: saved.smtpPasswordSet,
        smtpVerifiedAt: saved.smtpVerifiedAt,
        updatedAt: saved.updatedAt,
      } : saved);
      setSavedSettings((current) => current ? {
        ...current,
        smtpHost: saved.smtpHost,
        smtpPort: saved.smtpPort,
        smtpSecure: saved.smtpSecure,
        smtpUser: saved.smtpUser,
        smtpFrom: saved.smtpFrom,
        smtpPasswordSet: saved.smtpPasswordSet,
        smtpVerifiedAt: saved.smtpVerifiedAt,
        updatedAt: saved.updatedAt,
      } : current);
      setSmtpPassword(""); setSmtpTest(null); setNotice("Đã lưu và kiểm tra kết nối SMTP thành công.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được cấu hình SMTP.");
    } finally { setSmtpSaving(false); }
  };

  const testSmtp = async () => {
    if (!settings) return;
    setSmtpTesting(true); setSmtpTest(null);
    try {
      const result = await browserApi<{ success: boolean; message: string; verifiedAt: string | null }>("/integrations/admin/test-smtp", {
        method: "POST",
        timeoutMs: 30_000,
        body: JSON.stringify({
          smtpHost: settings.smtpHost, smtpPort: Number(settings.smtpPort),
          smtpSecure: settings.smtpSecure, smtpUser: settings.smtpUser,
          smtpFrom: settings.smtpFrom, ...(smtpPassword ? { smtpPassword } : {}),
        }),
      });
      if (!result?.success) throw new Error(result?.message || "Máy chủ SMTP chưa xác nhận kết nối.");
      setSmtpTest({ ok: true, message: `${result.message || "Kết nối SMTP thành công."} Bạn có thể lưu cấu hình.` });
      if (result.verifiedAt) {
        setSettings((current) => current ? { ...current, smtpVerifiedAt: result.verifiedAt } : current);
        setSavedSettings((current) => current ? { ...current, smtpVerifiedAt: result.verifiedAt } : current);
      }
    } catch (cause) {
      setSmtpTest({
        ok: false,
        message: cause instanceof Error ? cause.message : "Kiểm tra SMTP thất bại. Vui lòng thử lại.",
      });
    } finally { setSmtpTesting(false); }
  };

  const createTelegramGroupPairing = async () => {
    setTelegramGroupPairingBusy(true); setError(""); setNotice(""); setTelegramTest(null);
    try {
      const result = await browserApi<TelegramGroupPairing>("/chat/admin/telegram/group-pairing", {
        method: "POST",
        body: JSON.stringify(telegramToken.trim() ? { botToken: telegramToken.trim() } : {}),
      });
      setTelegramGroupPairing(result);
      setNotice("Đã tạo mã ghép. Gửi lệnh vào đúng nhóm rồi bấm Tìm nhóm đã ghép.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tạo được mã ghép nhóm Telegram.");
    } finally { setTelegramGroupPairingBusy(false); }
  };

  const discoverTelegramGroup = async () => {
    if (!telegramGroupPairing) return;
    setTelegramGroupPairingBusy(true); setError(""); setNotice("");
    try {
      const result = await browserApi<{
        found: boolean;
        valid?: boolean;
        botName?: string;
        botUsername?: string | null;
        groupTitle?: string;
        groupChatId?: string;
        expiresAt?: string;
      }>("/chat/admin/telegram/group-pairing/discover", {
        method: "POST",
        body: JSON.stringify({ code: telegramGroupPairing.code }),
      });
      if (!result.found || !result.groupChatId || !result.groupTitle) {
        setNotice("Chưa tìm thấy lệnh trong nhóm. Hãy gửi lệnh hiển thị bên dưới rồi thử lại.");
        return;
      }
      setTelegramGroupId(result.groupChatId);
      setTelegramTest({
        botName: result.botName ?? "Telegram Bot",
        botUsername: result.botUsername ?? null,
        groupTitle: result.groupTitle,
        groupChatId: result.groupChatId,
      });
      setTelegramGroupPairing(null);
      setNotice(`Đã nhận diện nhóm ${result.groupTitle}. Group ID đã được điền tự động.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tìm thấy nhóm Telegram.");
    } finally { setTelegramGroupPairingBusy(false); }
  };

  const testTelegram = async () => {
    setTelegramTesting(true); setError(""); setNotice(""); setTelegramTest(null);
    try {
      const result = await browserApi<TelegramTest>("/chat/admin/telegram/test", {
        method: "POST", body: JSON.stringify({
          ...(telegramToken.trim() ? { botToken: telegramToken.trim() } : {}),
          groupChatId: telegramGroupId.trim(),
        }),
      });
      setTelegramTest(result); setTelegramGroupId(result.groupChatId);
      setNotice("Thông tin Telegram hợp lệ.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kiểm tra Telegram thất bại.");
    } finally { setTelegramTesting(false); }
  };

  const saveTelegram = async () => {
    const groupChanged = Boolean(telegram?.groupChatId && telegramGroupId.trim() !== telegram.groupChatId);
    setTelegramSaving(true); setError(""); setNotice("");
    try {
      await browserApi("/chat/admin/telegram/settings", {
        method: "PATCH", body: JSON.stringify({
          ...(telegramToken.trim() ? { botToken: telegramToken.trim() } : {}),
          groupChatId: telegramGroupId.trim(),
          mode: telegramMode,
        }),
      });
      setTelegramToken(""); setTelegramTest(null); setTelegramLinkCode("");
      const updated = await browserApi<TelegramStatus>("/chat/admin/telegram/link", { cache: "no-store" });
      setTelegram(updated); setTelegramGroupId(updated.groupChatId ?? "");
      setTelegramGroupPairing(null);
      setTelegramMode(updated.mode);
      setNotice(groupChanged
        ? "Đã chuyển Telegram sang nhóm mới. Lịch sử vẫn còn trên web; các hội thoại cũ sẽ được tạo topic mới trong nhóm này."
        : "Đã lưu và kết nối Telegram.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được Telegram.");
    } finally { setTelegramSaving(false); }
  };

  const disconnectTelegram = async () => {
    if (!window.confirm("Ngắt bot Telegram khỏi hệ thống chat?")) return;
    setTelegramSaving(true); setError("");
    try {
      await browserApi("/chat/admin/telegram/settings", { method: "DELETE" });
      setTelegram(await browserApi<TelegramStatus>("/chat/admin/telegram/link", { cache: "no-store" }));
      setTelegramGroupPairing(null); setTelegramLinkCode(""); setNotice("Đã ngắt kết nối Telegram.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không ngắt được Telegram.");
    } finally { setTelegramSaving(false); }
  };

  const createTelegramLinkCode = async () => {
    setTelegramLinkBusy(true); setError(""); setNotice("");
    try {
      const result = await browserApi<{ code: string }>("/chat/admin/telegram/link-code", { method: "POST" });
      setTelegramLinkCode(result.code);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tạo được mã liên kết Telegram.");
    } finally { setTelegramLinkBusy(false); }
  };

  const saveTelegramNotifications = async () => {
    if (!telegramNotificationDraft) return;
    setTelegramNotificationsSaving(true); setError(""); setNotice("");
    try {
      const result = await browserApi<TelegramNotifications>("/admin/notifications/telegram-settings", {
        method: "PATCH", body: JSON.stringify({ preferences: telegramNotificationDraft }),
      });
      setTelegramNotifications(result); setTelegramNotificationDraft(result.preferences);
      setNotice("Đã lưu các nhóm thông báo Telegram.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được nhóm thông báo Telegram.");
    } finally { setTelegramNotificationsSaving(false); }
  };

  const retryTelegramNotifications = async () => {
    setTelegramRetrying(true); setError(""); setNotice("");
    try {
      const result = await browserApi<{ retried: number }>("/admin/notifications/telegram-deliveries/retry", { method: "POST" });
      setNotice(`Đã đưa ${result.retried} thông báo lỗi vào hàng đợi gửi lại.`);
      setTelegramNotifications(await browserApi<TelegramNotifications>("/admin/notifications/telegram-settings", { cache: "no-store" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gửi lại thông báo Telegram.");
    } finally { setTelegramRetrying(false); }
  };

  useEffect(() => {
    if (loading || !settings || openedHashRef.current) return;
    openedHashRef.current = true;
    const target = document.getElementById(window.location.hash.slice(1));
    if (target instanceof HTMLDetailsElement) target.open = true;
  }, [loading, settings]);

  const googleDirty = Boolean(settings && savedSettings && settings.googleClientId !== savedSettings.googleClientId);
  const stockThresholdDirty = Boolean(settings && savedSettings && settings.lowStockThreshold !== savedSettings.lowStockThreshold);
  const smtpDirty = Boolean(settings && savedSettings && (
    settings.smtpHost !== savedSettings.smtpHost || settings.smtpPort !== savedSettings.smtpPort ||
    settings.smtpSecure !== savedSettings.smtpSecure || settings.smtpUser !== savedSettings.smtpUser ||
    settings.smtpFrom !== savedSettings.smtpFrom || smtpPassword.length > 0
  ));
  const vnpayDirty = Boolean(settings && savedSettings && (
    settings.vnpayEnabled !== savedSettings.vnpayEnabled || settings.vnpayTmnCode !== savedSettings.vnpayTmnCode ||
    settings.vnpayPaymentUrl !== savedSettings.vnpayPaymentUrl || settings.vnpayReturnUrl !== savedSettings.vnpayReturnUrl ||
    settings.vnpayIpnUrl !== savedSettings.vnpayIpnUrl || vnpaySecret.length > 0
  ));
  const facebookDirty = Boolean(settings && savedSettings && (
    settings.facebookPageId !== savedSettings.facebookPageId ||
    facebookPageToken.length > 0 || facebookAppSecret.length > 0 || facebookVerifyToken.length > 0
  ));
  const telegramDirty = Boolean(telegramToken.trim() || telegramGroupId.trim() !== (telegram?.groupChatId ?? "") || telegramMode !== telegram?.mode || telegramGroupPairing);
  const telegramNotificationsDirty = Boolean(telegramNotificationDraft && telegramNotifications && (Object.keys(telegramTopicLabels) as TelegramTopicKey[]).some((key) => telegramNotificationDraft[key] !== telegramNotifications.preferences[key]));

  return (
    <div className="h-full w-full min-w-0 overflow-y-auto">
      <div className="w-full pb-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Cấu hình hệ thống</h1>
            <p className="mt-1 text-sm text-slate-500">Quản lý đăng nhập, email, thanh toán, hội thoại và tích hợp vận chuyển.</p>
          </div>
          <button onClick={() => void refresh()} disabled={loading} aria-label="Làm mới cấu hình" className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[2px] border border-slate-200 bg-white text-vnx-primary hover:bg-[#edf7dc] disabled:opacity-50">
            <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {error && <p role="alert" className="mb-4 rounded-[2px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-[2px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={17} />{notice}</p>}
        {loading || !settings ? <AdminLoadingPanel rows={5} /> : <>
          <details id="stock-threshold" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
            <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-lime-50 text-lime-700"><PackageCheck size={19} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Cảnh báo tồn kho thấp</span><span className="mt-1 block text-sm text-slate-500">Áp dụng cho phiên bản đang theo dõi tồn kho; số khả dụng được tính sau khi trừ số lượng đang giữ cho đơn hàng.</span></span>
              <StatusBadge tone={stockThresholdDirty ? "amber" : "green"}>{stockThresholdDirty ? "Có thay đổi chưa lưu" : `Đang cảnh báo ≤ ${settings.lowStockThreshold}`}</StatusBadge>
              <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid gap-3 sm:max-w-xl sm:grid-cols-[1fr_auto] sm:items-end">
              <label className={labelClass}>Số lượng tồn khả dụng tối đa<input className={inputClass} type="number" min={1} max={10000} step={1} value={settings.lowStockThreshold} onChange={(event) => update("lowStockThreshold", Number(event.target.value))} /><span className="text-xs font-normal text-slate-500">Ví dụ: đặt 5 sẽ cảnh báo khi còn từ 0 đến 5 sản phẩm. Giá trị hợp lệ 1–10.000.</span></label>
              <button type="button" onClick={() => void saveStockThreshold()} disabled={stockThresholdSaving || !stockThresholdDirty} className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"><Save size={15} />{stockThresholdSaving ? "Đang lưu…" : "Lưu ngưỡng"}</button>
            </div>
          </details>

          <details id="google" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
            <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-white ring-1 ring-slate-200"><FcGoogle size={20} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Google Login</span><span className="mt-1 block text-sm text-slate-500">Client ID là thông tin công khai; thay đổi có hiệu lực khi tải lại trang đăng nhập.</span></span>
              <StatusBadge tone={googleDirty ? "amber" : settings.googleClientId.trim() ? "green" : "slate"}>{googleDirty ? "Có thay đổi chưa lưu" : settings.googleClientId.trim() ? "Đã cấu hình" : "Chưa cấu hình"}</StatusBadge>
              <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <label className={labelClass}>Google Client ID<input className={inputClass} value={settings.googleClientId} onChange={(e) => { update("googleClientId", e.target.value); setGoogleCheck(null); }} placeholder="...apps.googleusercontent.com" /></label>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" onClick={testGoogleClientId} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">Kiểm tra Client ID</button>
              <button type="button" onClick={() => void saveGoogle()} disabled={googleSaving} className="flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60"><Save size={15} />{googleSaving ? "Đang lưu…" : "Lưu Google Login"}</button>
            </div>
            {googleCheck && <p role="status" className={`mt-3 text-sm ${googleCheck.ok ? "text-emerald-700" : "text-red-700"}`}>{googleCheck.text}</p>}
            <details className={guideClass}><summary className="cursor-pointer font-semibold text-slate-800">Hướng dẫn cấu hình Google Login</summary><ol className="mt-3 grid gap-2 text-sm leading-6 text-slate-700 md:grid-cols-3"><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">1</span><span>Trong Google Cloud Console, chọn dự án, cấu hình OAuth consent screen và thêm thông tin ứng dụng.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">2</span><span>Mở APIs &amp; Services → Credentials → Create Credentials → OAuth client ID → Web application.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">3</span><span>Thêm domain đang chạy vào Authorized JavaScript origins, ví dụ <code>https://your-domain.example</code>. Khi chuyển website chính thức, thêm <code>https://your-domain.example</code>.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">4</span><span>Sao chép Client ID vào đây rồi lưu. Nút kiểm tra chỉ kiểm tra định dạng; hãy thử đăng nhập thật ở đúng domain để xác nhận origins và consent screen.</span></li></ol><a className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-vnx-primary transition-colors hover:bg-[#edf7dc]" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Credentials <ExternalLink size={13} /></a></details>
          </details>

          <details id="smtp" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
            <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-emerald-50 text-emerald-700"><MailCheck size={19} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Email · Mailcow / SMTP</span><span className="mt-1 block text-sm text-slate-500">Mật khẩu được mã hóa khi lưu và không hiển thị lại. Để trống nếu muốn giữ mật khẩu hiện tại.</span></span>
              <StatusBadge tone={smtpDirty || smtpTest?.ok === false ? "amber" : smtpTest?.ok || settings.smtpVerifiedAt ? "green" : settings.smtpPasswordSet && settings.smtpHost && settings.smtpUser ? "blue" : "slate"}>{smtpDirty ? "Có thay đổi chưa lưu" : smtpTesting ? "Đang kiểm tra…" : smtpTest?.ok === false ? "Kiểm tra thất bại" : smtpTest?.ok ? "Kết nối thành công" : settings.smtpVerifiedAt ? "Đã kiểm tra SMTP" : settings.smtpPasswordSet && settings.smtpHost && settings.smtpUser ? "Đã lưu · chưa kiểm tra" : "Chưa cấu hình đủ"}</StatusBadge>
              <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>SMTP Host<input className={inputClass} value={settings.smtpHost} onChange={(e) => { update("smtpHost", e.target.value); setSmtpTest(null); }} /></label>
              <label className={labelClass}>SMTP Port<input className={inputClass} type="number" min={1} max={65535} value={settings.smtpPort} onChange={(e) => { update("smtpPort", Number(e.target.value)); setSmtpTest(null); }} /></label>
              <label className={labelClass}>Tài khoản mailbox<input className={inputClass} autoComplete="off" value={settings.smtpUser} onChange={(e) => { update("smtpUser", e.target.value); setSmtpTest(null); }} /></label>
              <label className={labelClass}>Mật khẩu mailbox<input className={inputClass} type="password" autoComplete="new-password" value={smtpPassword} onChange={(e) => { setSmtpPassword(e.target.value); setSmtpTest(null); }} placeholder={settings.smtpPasswordSet ? "Đã lưu · nhập nếu muốn thay" : "Nhập mật khẩu mailbox"} /></label>
              <label className={`${labelClass} sm:col-span-2`}>Địa chỉ người gửi<input className={inputClass} value={settings.smtpFrom} onChange={(e) => { update("smtpFrom", e.target.value); setSmtpTest(null); }} placeholder="PNTECH <email@domain.vn>" /></label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 sm:col-span-2"><input type="checkbox" checked={settings.smtpSecure} onChange={(e) => { update("smtpSecure", e.target.checked); setSmtpTest(null); }} className="h-4 w-4 accent-vnx-primary" />Dùng TLS ngầm định (bật cho cổng 465; cổng 587 thường để tắt STARTTLS)</label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => void testSmtp()} disabled={smtpTesting || smtpSaving} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">{smtpTesting ? "Đang kiểm tra kết nối…" : "Kiểm tra kết nối SMTP"}</button>
              <button onClick={() => void saveSmtp()} disabled={smtpSaving} className="flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60"><Save size={15} />{smtpSaving ? "Đang lưu…" : "Lưu SMTP"}</button>
            </div>
            {smtpTest && <p role={smtpTest.ok ? "status" : "alert"} className={`mt-3 flex items-start gap-2 text-sm ${smtpTest.ok ? "text-emerald-700" : "text-red-700"}`}><span aria-hidden="true">{smtpTest.ok ? "✓" : "!"}</span><span>{smtpTest.message}</span></p>}
            {!smtpDirty && settings.smtpVerifiedAt && !smtpTest && <p className="mt-2 text-xs text-slate-500">Kiểm tra kết nối thành công lần cuối: {new Date(settings.smtpVerifiedAt).toLocaleString("vi-VN")}. Bấm kiểm tra lại để xác nhận trạng thái hiện tại.</p>}
            <details className={guideClass}><summary className="cursor-pointer font-semibold text-slate-800">Hướng dẫn Mailcow thực tế</summary><ol className="mt-3 grid gap-2 text-sm leading-6 text-slate-700 md:grid-cols-3"><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">1</span><span>Dùng hostname SMTP có chứng chỉ TLS hợp lệ (ví dụ <code>mail.your-domain.example</code>), không dùng IP container.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">2</span><span>Khuyến nghị cổng <code>587</code>: TLS ngầm định tắt để thư viện SMTP nâng cấp bằng STARTTLS. Cổng <code>465</code> dùng TLS ngầm định bật.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">3</span><span>Tài khoản là địa chỉ mailbox đầy đủ; mật khẩu là mật khẩu mailbox được tạo trong Mailcow. Địa chỉ người gửi nên thuộc mailbox/domain được phép gửi.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">4</span><span>Kiểm tra kết nối trước khi lưu. Nếu thất bại, kiểm tra DNS, firewall outbound, chứng chỉ TLS và quyền SMTP AUTH trong Mailcow.</span></li></ol><p className="mt-2">Mailcow thường dùng cấu hình client submission 587/STARTTLS hoặc 465/TLS; xác nhận hostname và chính sách của máy chủ Mailcow đang vận hành.</p></details>
          </details>

          <details id="vnpay" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
            <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-blue-50 text-vnx-primary"><WalletCards size={19} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Thanh toán VNPay</span><span className="mt-1 block text-sm text-slate-500">Hash Secret được mã hóa khi lưu và không hiển thị lại. Có thể cấu hình Sandbox trước; Production cần bộ thông tin merchant riêng.</span></span>
              <StatusBadge tone={vnpayDirty ? "amber" : settings.vnpayEnabled && settings.vnpayConfigured ? "green" : settings.vnpayConfigured ? "blue" : "slate"}>{vnpayDirty ? "Có thay đổi chưa lưu" : settings.vnpayEnabled && settings.vnpayConfigured ? "Đang bật" : settings.vnpayConfigured ? "Đã cấu hình · đang tắt" : "Chưa cấu hình đủ"}</StatusBadge>
              <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Terminal ID / Mã Website<input className={inputClass} maxLength={8} value={settings.vnpayTmnCode} onChange={(e) => { update("vnpayTmnCode", e.target.value); setVnpayCheck(null); }} placeholder="8 ký tự do VNPay cấp" /></label>
              <label className={labelClass}>Hash Secret<input className={inputClass} type="password" autoComplete="new-password" value={vnpaySecret} onChange={(e) => { setVnpaySecret(e.target.value); setVnpayCheck(null); }} placeholder={settings.vnpayHashSecretSet ? "Đã lưu · nhập nếu muốn thay" : "Nhập secret của đúng môi trường"} /></label>
              <label className={labelClass}>Môi trường thanh toán<select className={inputClass} value={settings.vnpayPaymentUrl} onChange={(e) => update("vnpayPaymentUrl", e.target.value)}><option value={sandboxPaymentUrl}>Sandbox / kiểm thử</option><option value={productionPaymentUrl}>Production / giao dịch thật</option></select></label>
              <label className={labelClass}>Return URL · khách quay về<input className={inputClass} value={settings.vnpayReturnUrl} onChange={(e) => update("vnpayReturnUrl", e.target.value)} placeholder="https://your-domain.example/thanh-toan/ket-qua/" /></label>
              <label className={labelClass}>IPN URL · VNPay báo kết quả server<input className={inputClass} value={settings.vnpayIpnUrl} onChange={(e) => update("vnpayIpnUrl", e.target.value)} placeholder="https://your-domain.example/api/v1/payments/vnpay/ipn" /></label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" aria-pressed={settings.vnpayEnabled} onClick={() => { update("vnpayEnabled", !settings.vnpayEnabled); setVnpayCheck(null); }} disabled={vnpaySaving} className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] border px-3 text-sm font-semibold transition-colors disabled:opacity-60 ${settings.vnpayEnabled ? "border-vnx-primary bg-blue-50 text-vnx-primary hover:bg-[#e4f2cd]" : "border-slate-300 bg-white text-slate-700 hover:border-vnx-primary hover:text-vnx-primary"}`}>{settings.vnpayEnabled ? <Power size={16} /> : <PowerOff size={16} />}{settings.vnpayEnabled ? "Đang chọn bật" : "Đang chọn tắt"}</button>
              <button type="button" onClick={checkVnpay} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">Kiểm tra dữ liệu</button>
              <button type="button" onClick={() => void saveVnpay()} disabled={vnpaySaving} className="flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:opacity-60"><Save size={15} />{vnpaySaving ? "Đang lưu…" : "Lưu VNPay"}</button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Chọn bật hoặc tắt, rồi bấm Lưu VNPay để áp dụng.</p>
            {vnpayCheck && <p role="status" className={`mt-3 text-sm ${vnpayCheck.ok ? "text-emerald-700" : "text-red-700"}`}>{vnpayCheck.text}</p>}
            <details className={guideClass}><summary className="cursor-pointer font-semibold text-slate-800">Hướng dẫn cấu hình và kiểm thử VNPay</summary><ol className="mt-3 grid gap-2 text-sm leading-6 text-slate-700 md:grid-cols-3"><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">1</span><span>Đăng ký/được cấp quyền merchant cho đúng môi trường. VNPay cấp Terminal ID và Hash Secret riêng; Sandbox và Production không dùng chung.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">2</span><span>Chọn Sandbox để thử. URL thanh toán Sandbox chính thức là <code>{sandboxPaymentUrl}</code>. Chỉ chọn Production khi VNPay đã cấp thông tin live; endpoint được chọn phải đúng hướng dẫn merchant hiện hành của VNPay.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">3</span><span>Return URL là trang khách được chuyển về sau khi thanh toán; IPN URL là endpoint backend công khai để VNPay server báo trạng thái. Đăng ký IPN URL tương ứng trong cấu hình merchant. Cả hai phải HTTPS và truy cập được từ Internet.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">4</span><span>Trên demo, dùng Return URL <code>https://your-domain.example/thanh-toan/ket-qua/</code> và IPN URL <code>https://your-domain.example/api/v1/payments/vnpay/ipn</code>. Khi lên domain chính thức, đổi cả hai sang <code>https://your-domain.example</code> và cập nhật URL IPN ở merchant.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">5</span><span>Nhập đúng bộ Terminal ID/Hash Secret của môi trường đã chọn, lưu cấu hình rồi bật thanh toán. “Kiểm tra dữ liệu” chỉ kiểm tra độ đầy đủ; xác thực thật bằng giao dịch sandbox và kiểm tra IPN nhận trạng thái thành công.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">6</span><span>Return URL chỉ phục vụ trải nghiệm khách; backend xác nhận đơn bằng chữ ký và IPN. Không gửi Hash Secret qua chat/email không bảo mật, không đưa secret vào frontend.</span></li></ol><p className="mt-2 flex items-start gap-2 rounded-[2px] bg-amber-50 p-3 text-amber-900"><ShieldCheck size={17} className="mt-1 shrink-0" /><span>Đừng bật môi trường Production trên demo hoặc dùng thông tin live tại đây. Cần cấu hình lại trên domain chính thức khi website WordPress được thay thế.</span></p><div className="mt-4 flex flex-wrap gap-2"><a className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-vnx-primary transition-colors hover:bg-[#edf7dc]" href="https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html" target="_blank" rel="noreferrer">Tài liệu tích hợp thanh toán VNPay <ExternalLink size={13} /></a><a className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-vnx-primary transition-colors hover:bg-[#edf7dc]" href="https://sandbox.vnpayment.vn/apis/docs/gioi-thieu/" target="_blank" rel="noreferrer">Giới thiệu Sandbox <ExternalLink size={13} /></a></div></details>
          </details>

          <details id="facebook-messenger" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
            <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-blue-50 text-blue-700"><FaFacebookF size={17} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Facebook Messenger · Fanpage</span><span className="mt-1 block text-sm text-slate-500">Nhận và trả lời hội thoại Messenger ngay trong Admin Inbox.</span></span>
              <StatusBadge tone={facebookDirty ? "amber" : settings.facebookWebhookVerifiedAt ? "green" : facebookTest?.ok ? "blue" : settings.facebookEnabled && settings.facebookConfigured ? "amber" : "slate"}>{facebookDirty ? "Có thay đổi chưa lưu" : facebookTesting ? "Đang kiểm tra Page…" : settings.facebookWebhookVerifiedAt ? "Webhook đã xác minh" : facebookTest?.ok ? "Page đã xác thực" : settings.facebookEnabled && settings.facebookConfigured ? "Đã lưu · chờ Meta xác minh" : "Chưa cấu hình"}</StatusBadge>
              <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Facebook Page ID<input className={inputClass} inputMode="numeric" value={settings.facebookPageId} onChange={(e) => { update("facebookPageId", e.target.value); setFacebookTest(null); }} placeholder="ID số của Fanpage" /></label>
              <label className={labelClass}>Page Access Token<input className={inputClass} type="password" autoComplete="new-password" value={facebookPageToken} onChange={(e) => { setFacebookPageToken(e.target.value); setFacebookTest(null); }} placeholder={settings.facebookPageAccessTokenSet ? "Đã lưu · nhập token mới nếu cần thay" : "Token của chính Facebook Page"} /></label>
              <label className={labelClass}>Meta App Secret<input className={inputClass} type="password" autoComplete="new-password" value={facebookAppSecret} onChange={(e) => { setFacebookAppSecret(e.target.value); setFacebookTest(null); }} placeholder={settings.facebookAppSecretSet ? "Đã lưu · nhập nếu muốn thay" : "App Settings → Basic → App Secret"} /></label>
              <label className={labelClass}>Webhook Verify Token<div className="flex gap-2"><input className={inputClass} autoComplete="off" value={facebookVerifyToken} onChange={(e) => { setFacebookVerifyToken(e.target.value); setFacebookTest(null); }} placeholder={settings.facebookVerifyTokenSet ? "Đã lưu · nhập nếu muốn thay" : "Tự tạo chuỗi bí mật tối thiểu 16 ký tự"} /><button type="button" onClick={generateFacebookVerifyToken} aria-label="Tạo Verify Token" title="Tạo Verify Token" className="grid h-10 w-11 shrink-0 cursor-pointer place-items-center rounded-[2px] border border-slate-300 bg-white text-vnx-primary hover:bg-[#edf7dc]"><KeyRound size={17} /></button></div></label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void testFacebook()} disabled={facebookTesting || facebookSaving || !settings.facebookPageId.trim()} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">{facebookTesting ? "Đang kiểm tra…" : "Kiểm tra Page Token"}</button>
              <button type="button" onClick={() => void saveFacebook()} disabled={facebookSaving || facebookTesting} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60"><Save size={15} />{facebookSaving ? "Đang lưu…" : "Lưu Facebook"}</button>
              {settings.facebookConfigured && <button type="button" onClick={() => void disconnectFacebook()} disabled={facebookSaving} className="h-9 cursor-pointer rounded-[2px] border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">Ngắt kết nối</button>}
            </div>
            {facebookTest && <p role={facebookTest.ok ? "status" : "alert"} className={`mt-3 flex items-start gap-2 text-sm ${facebookTest.ok ? "text-emerald-700" : "text-red-700"}`}><span aria-hidden="true">{facebookTest.ok ? "✓" : "!"}</span><span>{facebookTest.message}</span></p>}
            {settings.facebookVerifiedAt && <p className="mt-2 text-xs text-slate-500">Page token được xác thực lần cuối: {new Date(settings.facebookVerifiedAt).toLocaleString("vi-VN")}{settings.facebookPageName ? ` · ${settings.facebookPageName}` : ""}.</p>}
            <div className="mt-3 rounded-[2px] border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950"><p className="font-semibold">Callback URL để nhập trong Meta</p><div className="mt-1 flex flex-wrap items-center gap-2"><code className="break-all">{facebookWebhookUrl}</code><button type="button" onClick={() => void navigator.clipboard.writeText(facebookWebhookUrl)} className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[2px] border border-blue-200 bg-white px-2 font-semibold text-vnx-primary hover:bg-[#e4f2cd]"><Copy size={13} />Sao chép</button></div></div>
            <p className="mt-3 flex items-start gap-2 rounded-[2px] border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950"><ShieldCheck size={16} className="mt-0.5 shrink-0" /><span>Callback xác minh Verify Token và chữ ký Meta, tin nhắn khách được lưu vào Admin Inbox. Bạn có thể bật subscription <code>messages</code> trong Meta để bắt đầu nhận hội thoại; tin văn bản được hỗ trợ, tệp đính kèm sẽ hiện thông báo.</span></p>
            {settings.facebookWebhookVerifiedAt && <p className="mt-2 text-xs text-emerald-700">Meta đã xác minh callback lúc {new Date(settings.facebookWebhookVerifiedAt).toLocaleString("vi-VN")}.</p>}
            <details className={guideClass}><summary className="cursor-pointer font-semibold text-slate-800">Hướng dẫn lấy quyền và cấu hình Fanpage</summary><ol className="mt-3 grid gap-2 text-sm leading-6 text-slate-700 md:grid-cols-2"><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">1</span><span>Mở Meta for Developers, chọn ứng dụng Meta đang dùng. Trong Messenger API Settings, chọn đúng Fanpage và tạo Page Access Token.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">2</span><span>Token cần quyền gửi/nhận Page messages như <code>pages_messaging</code>; quyền quản lý đăng ký webhook thường cần <code>pages_manage_metadata</code>. Người tạo token phải có quyền nhắn tin cho Page.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">3</span><span>Trong App Settings → Basic, lấy App Secret. Không gửi secret qua chat; nhập trực tiếp ở đây. Nút kiểm tra xác nhận Page ID và Page Access Token gọi được Graph API.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">4</span><span>Verify Token là chuỗi do mình tự tạo, không phải token Meta cấp. Nhập cùng chuỗi vào Webhooks → Messenger → Verify Token khi xác minh callback.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">5</span><span>Webhook đã sẵn sàng nhận tin. Trong Webhooks → Messenger → Page subscriptions, chọn field <code>messages</code> rồi đăng ký đúng Fanpage; có thể chọn thêm <code>message_deliveries</code> và <code>message_reads</code>.</span></li></ol><a className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-vnx-primary transition-colors hover:bg-[#edf7dc]" href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">Mở Meta for Developers <ExternalLink size={13} /></a></details>
          </details>

          <details id="telegram" className="group mb-5 scroll-mt-6 rounded-[2px] border border-slate-200 bg-white p-5 shadow-sm">
            <summary className="flex cursor-pointer list-none items-start gap-3 outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary group-open:mb-4 [&::-webkit-details-marker]:hidden">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[2px] bg-sky-50 text-sky-600"><FaTelegramPlane size={19} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Telegram Chat</span><span className="mt-1 block text-sm text-slate-500">Cấu hình bot, chọn cách nhận tin và liên kết tài khoản Admin.</span></span>
              <StatusBadge tone={telegramDirty ? "amber" : telegram?.enabled ? "green" : telegramTesting || telegramTest ? "blue" : telegram?.configured ? "amber" : "slate"}>{telegramDirty ? "Có thay đổi chưa lưu" : telegram?.enabled ? `Đã kết nối · ${telegram.mode === "WEBHOOK" ? "Webhook" : "Long polling"}` : telegramTesting ? "Đang kiểm tra…" : telegramTest ? "Kiểm tra thành công · chưa lưu" : telegram?.configured ? "Đã lưu · chưa kết nối" : "Chưa cấu hình"}</StatusBadge>
              <ChevronDown size={18} className="mt-2 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Bot Token<input className={inputClass} type="password" autoComplete="new-password" value={telegramToken} onChange={(e) => { setTelegramToken(e.target.value); setTelegramTest(null); setTelegramGroupPairing(null); }} placeholder={telegram?.configured ? "Đã lưu · nhập token mới để thay" : "Nhập token từ BotFather"} /></label>
              <div className="grid gap-1.5 text-sm font-medium text-slate-700">
                <span>Nhóm Telegram</span>
                <div className="flex min-h-10 items-center rounded-[2px] border border-slate-300 bg-slate-50 px-3 text-sm font-normal text-slate-700">
                  {telegramGroupId ? `${telegramTest?.groupTitle ?? "Đã ghép nhóm"} · ${telegramGroupId}` : "Chưa ghép nhóm"}
                </div>
                <p className="text-xs font-normal text-slate-500">Group ID sẽ được nhận diện tự động từ lệnh ghép; bạn không cần tìm hoặc nhập thủ công.</p>
              </div>
            </div>
            {telegram?.enabled && <p className="mt-3 text-xs text-amber-700">Muốn ghép sang nhóm khác, hãy ngắt kết nối Telegram hiện tại trước.</p>}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void createTelegramGroupPairing()} disabled={telegramGroupPairingBusy || telegram?.enabled || (!telegram?.configured && !telegramToken.trim())} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">{telegramGroupPairingBusy ? "Đang tạo mã…" : "Tạo mã ghép nhóm"}</button>
              {telegramGroupId && <button type="button" onClick={() => void testTelegram()} disabled={telegramTesting || telegramGroupPairingBusy} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">{telegramTesting ? "Đang kiểm tra…" : "Kiểm tra Telegram"}</button>}
              {telegramGroupId && <button type="button" onClick={() => void saveTelegram()} disabled={telegramSaving || telegramGroupPairingBusy} className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:opacity-50">{telegramSaving ? "Đang lưu…" : "Lưu Telegram"}</button>}
              {telegram?.enabled && <button onClick={() => void disconnectTelegram()} disabled={telegramSaving} className="h-9 cursor-pointer rounded-[2px] border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">Ngắt kết nối</button>}
            </div>
            {telegramGroupPairing && <div className="mt-3 rounded-[2px] border border-blue-200 bg-blue-50 p-4">
              <p className="text-sm font-semibold text-slate-900">Gửi lệnh này trong nhóm Telegram muốn ghép</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <code className="rounded-[2px] bg-white px-3 py-2 text-sm font-semibold text-vnx-primary">{telegramGroupPairing.commandText}</code>
                <button type="button" onClick={() => void navigator.clipboard.writeText(telegramGroupPairing.commandText)} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Copy size={14} />Sao chép</button>
                <button type="button" onClick={() => void discoverTelegramGroup()} disabled={telegramGroupPairingBusy} className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:opacity-50">{telegramGroupPairingBusy ? "Đang tìm nhóm…" : "Tìm nhóm đã ghép"}</button>
              </div>
              <p className="mt-2 text-xs text-slate-600">Mã chỉ dùng một lần và hết hạn sau 10 phút. Nhóm cần bật Topics; bot cần quyền quản lý Topics và gửi tin.</p>
            </div>}
            <fieldset className="mt-4 rounded-[2px] border border-slate-200 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-800">Cách nhận tin từ Telegram</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["WEBHOOK", "LONG_POLLING"] as const).map((mode) => <label key={mode} className={`flex cursor-pointer gap-3 rounded-[2px] border p-3 text-sm ${telegramMode === mode ? "border-vnx-primary bg-blue-50" : "border-slate-200 bg-white hover:border-[#a8b7a1]"}`}>
                  <input type="radio" name="telegram-mode" value={mode} checked={telegramMode === mode} onChange={() => setTelegramMode(mode)} className="mt-1 accent-vnx-primary" />
                  <span><span className="block font-semibold text-slate-900">{mode === "WEBHOOK" ? "Webhook" : "Long polling"}</span><span className="mt-1 block text-xs leading-5 text-slate-600">{mode === "WEBHOOK" ? "Telegram gửi tin tới URL HTTPS của website." : "Backend chủ động lấy tin từ Telegram; phù hợp khi chưa có HTTPS công khai."}</span></span>
                </label>)}
              </div>
              {telegramMode === "WEBHOOK" && <p className="mt-3 break-all text-xs text-slate-600">URL webhook: <code>{telegram?.webhookUrl ?? "Cần cấu hình FRONTEND_URL HTTPS trước khi lưu."}</code></p>}
              <p className="mt-2 text-xs text-slate-500">Chọn một chế độ rồi bấm Lưu Telegram để áp dụng. Hệ thống tự gỡ webhook khi chuyển sang long polling.</p>
            </fieldset>
            {telegramTest && <p className="mt-3 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} />Bot kết nối được với nhóm {telegramTest.groupTitle}{telegramTest.botUsername ? ` · @${telegramTest.botUsername}` : ""}.</p>}
            <div className="mt-5 rounded-[2px] border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="text-sm font-semibold text-slate-900">Liên kết Telegram của Admin</p><p className="mt-1 text-xs text-slate-600">{telegram?.linked ? `Đã liên kết với Telegram ID ${telegram.telegramUserId}.` : "Chưa liên kết tài khoản Telegram."}</p></div>
                <button type="button" onClick={() => void createTelegramLinkCode()} disabled={!telegram?.enabled || telegramLinkBusy} className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">{telegramLinkBusy ? "Đang tạo…" : telegram?.linked ? "Tạo mã liên kết lại" : "Tạo mã liên kết"}</button>
              </div>
              {telegramLinkCode && <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[2px] border border-blue-200 bg-white p-3"><code className="text-sm font-semibold text-vnx-primary">/link {telegramLinkCode}</code><button type="button" onClick={() => void navigator.clipboard.writeText(`/link ${telegramLinkCode}`)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[2px] border border-slate-200 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Copy size={14} />Sao chép</button><p className="w-full text-xs text-slate-600">Gửi lệnh này trong chat riêng với bot. Mã chỉ dùng một lần và hết hạn sau 10 phút.</p></div>}
            </div>
            <div className="mt-4 rounded-[2px] border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-sm font-semibold text-slate-900">Thông báo Admin qua Telegram</p><p className="mt-1 text-xs leading-5 text-slate-600">Mỗi nhóm sự kiện được gửi vào một topic riêng; topic chat khách hiện có không bị thay đổi.</p></div>
                <div className="flex items-center gap-2 text-xs"><StatusBadge tone={telegramNotifications?.enabled ? "green" : "slate"}>{telegramNotifications?.enabled ? "Telegram sẵn sàng" : "Cần kết nối Telegram"}</StatusBadge><span className="text-slate-500">Chờ: {telegramNotifications?.pendingDeliveries ?? 0} · Lỗi: {telegramNotifications?.failedDeliveries ?? 0}</span></div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {(Object.keys(telegramTopicLabels) as TelegramTopicKey[]).map((key) => <label key={key} className="flex cursor-pointer items-start gap-2 rounded-[2px] border border-slate-200 bg-white p-3 text-sm"><input type="checkbox" checked={telegramNotificationDraft?.[key] ?? true} onChange={(event) => setTelegramNotificationDraft((current) => current ? { ...current, [key]: event.target.checked } : current)} className="mt-0.5 accent-vnx-primary" /><span className="min-w-0 flex-1"><span className="block font-medium text-slate-800">{telegramTopicLabels[key]}</span><span className="mt-0.5 block text-xs text-slate-500">Topic: {telegramNotifications?.topics[key].ready ? "Đã tạo" : "Tạo tự động khi có thông báo đầu tiên"}</span></span></label>)}
              </div>
              <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void saveTelegramNotifications()} disabled={!telegramNotifications?.enabled || !telegramNotificationsDirty || telegramNotificationsSaving} className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">{telegramNotificationsSaving ? "Đang lưu…" : "Lưu nhóm thông báo"}</button>{Boolean(telegramNotifications?.failedDeliveries) && <button type="button" onClick={() => void retryTelegramNotifications()} disabled={telegramRetrying} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50">{telegramRetrying ? "Đang gửi lại…" : "Gửi lại thông báo lỗi"}</button>}</div>
            </div>
            <details className={guideClass}><summary className="cursor-pointer font-semibold text-slate-800">Hướng dẫn tạo bot và kết nối nhóm</summary><ol className="mt-3 grid gap-2 text-sm leading-6 text-slate-700 md:grid-cols-3"><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">1</span><span>Tạo bot qua <code>@BotFather</code> và nhập Bot Token ở trên. Hãy giữ token riêng tư.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">2</span><span>Thêm bot vào nhóm hỗ trợ, bật Topics, cấp quyền gửi tin và quản lý topic.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">3</span><span>Bấm <b>Tạo mã ghép nhóm</b>, gửi nguyên lệnh được cấp vào đúng nhóm, rồi bấm <b>Tìm nhóm đã ghép</b>. PNTECH sẽ tự nhận diện Group ID và kiểm tra quyền của bot.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">4</span><span>Chọn Webhook nếu website có HTTPS công khai hoặc Long polling nếu chưa có, rồi bấm Lưu Telegram. Tạo mã liên kết riêng bên dưới và gửi lệnh <code>/link MÃ</code> trong chat riêng với bot để liên kết tài khoản Admin.</span></li><li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-vnx-primary text-xs font-bold text-white">5</span><span>Trả lời khách bằng Reply trong topic; tin không Reply là ghi chú nội bộ. Mỗi bot chỉ dùng một chế độ nhận tin tại một thời điểm.</span></li></ol><p className="mt-4">Tham khảo <a className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-vnx-primary transition-colors hover:bg-[#edf7dc]" href="https://core.telegram.org/bots/api" target="_blank" rel="noreferrer">Telegram Bot API <ExternalLink className="inline" size={13} /></a>.</p></details>
          </details>
        </>}
        <AiSettingsSection />
        <LogisticsSettingsSections key={logisticsRefreshVersion} />
      </div>
    </div>
  );
}
