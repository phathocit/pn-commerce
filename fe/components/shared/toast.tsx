"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle, Info, X } from "lucide-react";
import { create } from "zustand";

type ToastType = "success" | "error" | "info";

interface Toast {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastStore {
  toasts: Toast[];
  add: (type: ToastType, message: string) => void;
  remove: (id: string) => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  add(type, message) {
    const id = Math.random().toString(36).slice(2);
    set((state) => ({ toasts: [...state.toasts.slice(-2), { id, type, message }] }));
  },
  remove(id) {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
}));

/** Shorthand helpers */
export const toast = {
  success: (message: string) => useToastStore.getState().add("success", message),
  error: (message: string) => useToastStore.getState().add("error", message),
  info: (message: string) => useToastStore.getState().add("info", message),
};

const EXIT_DURATION_MS = 180;
const DURATION_BY_TYPE: Record<ToastType, number> = {
  success: 3000,
  info: 4000,
  error: 6000,
};

function ToastItem({ toast: t }: { toast: Toast }) {
  const remove = useToastStore((s) => s.remove);
  const [isExiting, setIsExiting] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isClosingRef = useRef(false);

  const dismiss = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    setIsExiting(true);
    exitTimerRef.current = setTimeout(() => remove(t.id), EXIT_DURATION_MS);
  }, [remove, t.id]);

  useEffect(() => {
    timerRef.current = setTimeout(dismiss, DURATION_BY_TYPE[t.type]);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, [dismiss, t.type]);

  const icons = {
    success: <CheckCircle2 className="h-[18px] w-[18px] text-emerald-600" aria-hidden="true" />,
    error: <XCircle className="h-[18px] w-[18px] text-red-600" aria-hidden="true" />,
    info: <Info className="h-[18px] w-[18px] text-blue-600" aria-hidden="true" />,
  };

  const iconBackgrounds = {
    success: "bg-emerald-50",
    error: "bg-red-50",
    info: "bg-blue-50",
  };

  return (
    <div
      role={t.type === "error" ? "alert" : "status"}
      aria-live={t.type === "error" ? "assertive" : "polite"}
      className={`flex items-start gap-3 rounded-[6px] border border-slate-200 bg-white px-3.5 py-3 shadow-[0_4px_18px_rgba(15,23,42,0.12)]
        ${isExiting ? "animate-toast-out" : "animate-toast-in"}`}
    >
      <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-[6px] ${iconBackgrounds[t.type]}`}>
        {icons[t.type]}
      </span>
      <p className="flex-1 pt-1 text-sm font-medium leading-snug text-slate-800">{t.message}</p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Đóng thông báo"
        className="ml-1 mt-0.5 shrink-0 rounded-[2px] p-0.5 text-slate-400 transition hover:text-slate-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-label="Thông báo"
      className="fixed left-1/2 top-4 z-[300] flex w-[calc(100vw-2rem)] max-w-[360px] -translate-x-1/2 flex-col gap-2"
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>
  );
}
