"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { AlertTriangle, Bell, CheckCheck, ClipboardList, CreditCard, MessageCircle, Package, RefreshCw, Truck, Boxes, X, ListFilter, Star } from "lucide-react";
import { ensureAuthenticated } from "@/features/auth/services/auth-session.controller";
import {
  getAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
  type AdminNotification,
} from "@/lib/api/admin";

const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));

function TypeIcon({ type }: { type: AdminNotification["type"] }) {
  if (type === "CHAT_MESSAGE") return <MessageCircle className="h-4 w-4 text-violet-700" />;
  if (type === "SHIPMENT_STATUS") return <Truck className="h-4 w-4 text-orange-700" />;
  if (type === "PAYMENT_SUCCESS") return <CreditCard className="h-4 w-4 text-emerald-700" />;
  if (type === "PAYMENT_REVIEW") return <AlertTriangle className="h-4 w-4 text-amber-700" />;
  if (type === "ORDER_ISSUE") return <AlertTriangle className="h-4 w-4 text-red-700" />;
  if (type === "LOW_STOCK") return <Boxes className="h-4 w-4 text-orange-700" />;
  if (type === "CONSULTATION_REQUEST") return <ClipboardList className="h-4 w-4 text-cyan-700" />;
  if (type === "PRODUCT_REVIEW") return <Star className="h-4 w-4 fill-amber-400 text-amber-600" />;
  return <Package className="h-4 w-4 text-blue-700" />;
}

const notificationCategories = [
  { id: "ALL", label: "Tất cả" },
  { id: "ORDERS", label: "Đơn hàng" },
  { id: "PAYMENTS", label: "Thanh toán" },
  { id: "SHIPPING", label: "Vận chuyển" },
  { id: "CHAT", label: "Tin nhắn" },
  { id: "CONSULTATIONS", label: "Tư vấn" },
  { id: "INVENTORY", label: "Tồn kho" },
  { id: "REVIEWS", label: "Đánh giá" },
] as const;

type NotificationCategory = (typeof notificationCategories)[number]["id"];

function getNotificationCategory(item: AdminNotification): Exclude<NotificationCategory, "ALL"> {
  if (item.type === "CHAT_MESSAGE") return "CHAT";
  if (item.type === "SHIPMENT_STATUS") return "SHIPPING";
  if (item.type === "PAYMENT_SUCCESS" || item.type === "PAYMENT_REVIEW") return "PAYMENTS";
  if (item.type === "CONSULTATION_REQUEST") return "CONSULTATIONS";
  if (item.type === "LOW_STOCK") return "INVENTORY";
  if (item.type === "PRODUCT_REVIEW") return "REVIEWS";
  if (item.type === "ORDER_ISSUE") {
    const text = `${item.title} ${item.body}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
    if (/ahamove|ghn|van don|van chuyen|giao hang|tai xe/.test(text)) return "SHIPPING";
    if (/vnpay|thanh toan|giao dich|doi soat/.test(text)) return "PAYMENTS";
  }
  return "ORDERS";
}

export function AdminNotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [latest, setLatest] = useState<AdminNotification | null>(null);
  const [category, setCategory] = useState<NotificationCategory>("ALL");
  const rootRef = useRef<HTMLDivElement>(null);
  const knownNotificationIds = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getAdminNotifications();
      setItems(result.items);
      setUnreadCount(result.unreadCount);
      result.items.forEach((item) => knownNotificationIds.current.add(item.id));
    } catch {
      // Keep the bell usable if the notifications endpoint is temporarily unavailable.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let socket: Socket | null = null;
    void ensureAuthenticated().then((auth) => {
      if (!active || auth.status !== "authenticated" || !auth.accessToken) return;
      const base = process.env.NEXT_PUBLIC_CHAT_SOCKET_URL || window.location.origin;
      socket = io(`${base}/notifications`, {
        path: "/socket.io",
        auth: { token: auth.accessToken },
        transports: ["websocket", "polling"],
      });
      socket.on("admin:notification", (notification: AdminNotification) => {
        const isNew = !knownNotificationIds.current.has(notification.id);
        knownNotificationIds.current.add(notification.id);
        setItems((current) => [notification, ...current.filter((item) => item.id !== notification.id)].slice(0, 30));
        if (isNew) {
          setUnreadCount((count) => count + (notification.readAt ? 0 : 1));
          setLatest(notification);
        }
      });
      socket.on("connect", () => void refresh());
    });
    const interval = window.setInterval(() => void refresh(), 60_000);
    return () => {
      active = false;
      socket?.disconnect();
      window.clearInterval(interval);
    };
  }, [refresh]);

  useEffect(() => {
    if (!latest) return;
    const timeout = window.setTimeout(() => setLatest(null), 7000);
    return () => window.clearTimeout(timeout);
  }, [latest]);

  useEffect(() => {
    const closeOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, []);

  const openNotification = async (item: AdminNotification) => {
    if (!item.readAt) {
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry));
      setUnreadCount((count) => Math.max(0, count - 1));
      void markAdminNotificationRead(item.id).catch(() => void refresh());
    }
    setOpen(false);
    let href = item.href;
    if (item.type === "CONSULTATION_REQUEST" && /^\/admin\/consultations\/?$/.test(href)) {
      const requestId = /^consultation:(.+):new$/.exec(item.dedupeKey ?? "")?.[1];
      if (requestId) href = `/admin/consultations?id=${encodeURIComponent(requestId)}`;
    }
    if (item.type === "PRODUCT_REVIEW" && /^\/admin\/product-reviews\/?$/.test(href)) {
      const reviewId = /^product-review:(.+):new$/.exec(item.dedupeKey ?? "")?.[1];
      if (reviewId) href = `/admin/product-reviews?reviewId=${encodeURIComponent(reviewId)}`;
    }
    if (item.type === "LOW_STOCK" && /^\/admin\/inventory\/?$/.test(href)) {
      const sku = item.body.split(" · ", 1)[0]?.trim();
      if (sku) href = `/admin/inventory?sku=${encodeURIComponent(sku)}`;
    }
    router.push(href);
  };

  const markAll = async () => {
    setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
    setUnreadCount(0);
    try {
      await markAllAdminNotificationsRead();
    } catch {
      void refresh();
    }
  };

  const categoryCounts = notificationCategories.reduce<Record<NotificationCategory, { total: number; unread: number }>>((counts, entry) => {
    counts[entry.id] = { total: 0, unread: 0 };
    return counts;
  }, {} as Record<NotificationCategory, { total: number; unread: number }>);
  for (const item of items) {
    const itemCategory = getNotificationCategory(item);
    categoryCounts.ALL.total += 1;
    if (!item.readAt) categoryCounts.ALL.unread += 1;
    categoryCounts[itemCategory].total += 1;
    if (!item.readAt) categoryCounts[itemCategory].unread += 1;
  }
  const visibleItems = category === "ALL" ? items : items.filter((item) => getNotificationCategory(item) === category);

  return (
    <>
    {latest && <button type="button" onClick={() => void openNotification(latest)} className="fixed right-4 top-20 z-[220] flex w-[min(92vw,380px)] cursor-pointer gap-3 rounded-[2px] border border-blue-200 bg-white p-4 text-left shadow-xl"><span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-blue-50"><TypeIcon type={latest.type} /></span><span className="min-w-0"><span className="block text-sm font-bold text-slate-900">{latest.title}</span><span className="mt-1 block line-clamp-2 text-xs text-slate-600">{latest.body}</span><span className="mt-2 block text-xs font-semibold text-vnx-primary">Mở nội dung</span></span><span className="sr-only">Mở thông báo mới</span></button>}
    <div ref={rootRef} className="relative ml-auto shrink-0">
      <button
        type="button"
        aria-label={unreadCount ? `Thông báo, ${unreadCount} chưa đọc` : "Thông báo"}
        aria-expanded={open}
        aria-controls="admin-notification-dropdown"
        onClick={() => { setOpen((value) => !value); if (!open) void refresh(); }}
        className="relative grid h-10 w-10 cursor-pointer place-items-center rounded-[2px] text-slate-600 transition-colors hover:bg-slate-100 hover:text-vnx-primary"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && <span className="absolute right-1 top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-xs font-bold leading-none text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>
      <section
        id="admin-notification-dropdown"
        aria-label="Thông báo Admin"
        aria-hidden={!open}
        inert={!open}
        data-open={open}
        className={`dropdown-curtain absolute right-0 top-12 z-[210] w-[min(92vw,390px)] origin-top-right overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-xl ${open ? "" : "pointer-events-none"}`}
      >
          <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div><h2 className="font-bold text-slate-900">Thông báo</h2><p className="text-xs text-slate-500">{unreadCount} tin chưa đọc</p></div>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => void refresh()} title="Làm mới" aria-label="Làm mới thông báo" className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
              <button type="button" onClick={() => void markAll()} disabled={!unreadCount} title="Đánh dấu đã đọc tất cả" aria-label="Đánh dấu đã đọc tất cả" className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-[#edf7dc] hover:text-vnx-primary disabled:cursor-not-allowed disabled:opacity-40"><CheckCheck className="h-4 w-4" /></button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Đóng" className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
          </header>
          <nav aria-label="Lọc thông báo theo nhóm" className="grid grid-cols-4 gap-1 border-b border-slate-100 px-3 py-2">
            {notificationCategories.map((entry) => {
              const active = category === entry.id;
              const count = categoryCounts[entry.id];
              return <button key={entry.id} type="button" onClick={() => setCategory(entry.id)} aria-pressed={active}
                className={`relative inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1 rounded-[2px] px-1 py-1.5 text-xs font-semibold transition-colors ${active ? "bg-blue-50 text-vnx-primary" : "text-slate-600 hover:bg-slate-100"}`}>
                {entry.id === "ALL" && <ListFilter className="h-3 w-3 shrink-0" />}
                {entry.label}
                {count.unread > 0 && <span className={`absolute right-0.5 top-0.5 min-w-3.5 rounded-full px-0.5 text-center text-xs leading-3.5 ${active ? "bg-vnx-primary text-white" : "bg-slate-200 text-slate-700"}`}>{count.unread > 99 ? "99+" : count.unread}</span>}
              </button>;
            })}
          </nav>
          <div className="max-h-[min(65vh,470px)] overflow-y-auto">
            {visibleItems.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-500">{items.length === 0 ? "Chưa có thông báo mới." : "Chưa có thông báo trong nhóm này."}</p> : visibleItems.map((item) => (
              <button key={item.id} type="button" onClick={() => void openNotification(item)} className={`flex w-full cursor-pointer gap-3 border-b border-slate-100 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${item.readAt ? "bg-white" : "bg-blue-50/60"}`}>
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white ring-1 ring-slate-200"><TypeIcon type={item.type} /></span>
                <span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold text-slate-900">{item.title}</span>{!item.readAt && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-vnx-primary" />}</span><span className="mt-1 block line-clamp-2 text-xs leading-5 text-slate-600">{item.body}</span><time className="mt-1 block text-xs text-slate-400">{dateLabel(item.createdAt)}</time></span>
              </button>
            ))}
          </div>
      </section>
    </div>
    </>
  );
}
