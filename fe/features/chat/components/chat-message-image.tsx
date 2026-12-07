"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { ensureAuthenticated } from "@/features/auth/services/auth-session.controller";
import { withApiTrailingSlash } from "@/lib/api/client";
import { silentRefreshToken } from "@/lib/http/auth-refresh";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002/api/v1";

export function ChatMessageImage({ messageId, alt, guestSession }: { messageId: string; alt: string; guestSession?: string }) {
  const [src, setSrc] = useState("");
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = "";

    void (async () => {
      const auth = guestSession ? null : await ensureAuthenticated();
      const accessToken = auth?.status === "authenticated" ? auth.accessToken : undefined;
      if (!guestSession && !accessToken) return;
      const url = guestSession
        ? `${API_URL}${withApiTrailingSlash(`/chat/guest/messages/${encodeURIComponent(messageId)}/image`)}`
        : `${API_URL}${withApiTrailingSlash(`/chat/messages/${encodeURIComponent(messageId)}/image`)}`;
      const requestImage = (token?: string) => fetch(url, {
        headers: guestSession
          ? { "X-Chat-Session": guestSession }
          : { Authorization: `Bearer ${token}` },
        credentials: "include",
        cache: "no-store",
      });
      let response = await requestImage(accessToken);
      if (!guestSession && response.status === 401) {
        const refreshed = await silentRefreshToken();
        if (refreshed.status !== "authenticated" || !refreshed.accessToken) return;
        response = await requestImage(refreshed.accessToken);
      }
      if (!response.ok) return;
      objectUrl = URL.createObjectURL(await response.blob());
      const image = new window.Image();
      image.onload = () => {
        if (active) setDimensions({ width: image.naturalWidth, height: image.naturalHeight });
      };
      image.src = objectUrl;
      if (active) setSrc(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    })().catch(() => undefined);

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [messageId, guestSession]);

  useEffect(() => {
    if (!isPreviewOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsPreviewOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPreviewOpen]);

  return (
    <div className="mt-2 block w-fit max-w-full overflow-hidden rounded-lg bg-slate-100">
      {src && dimensions ? (
        <>
          <button type="button" onClick={() => setIsPreviewOpen(true)} aria-label="Xem ảnh kích thước lớn" className="block cursor-zoom-in">
            <Image src={src} alt={alt} width={dimensions.width} height={dimensions.height} unoptimized className="h-auto max-h-[420px] max-w-full w-auto object-contain" />
          </button>
          {isPreviewOpen && (
            <div role="dialog" aria-modal="true" aria-label="Xem ảnh" onClick={() => setIsPreviewOpen(false)} className="fixed inset-0 z-[100] flex cursor-zoom-out items-center justify-center bg-black/85 p-4 sm:p-8">
              <button type="button" aria-label="Đóng trình xem ảnh" onClick={() => setIsPreviewOpen(false)} className="absolute right-4 top-4 z-10 grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <X className="h-6 w-6" />
              </button>
              <Image src={src} alt={alt} width={dimensions.width} height={dimensions.height} unoptimized onClick={(event) => event.stopPropagation()} className="max-h-full max-w-full cursor-default object-contain" />
            </div>
          )}
        </>
      ) : (
        <div className="grid h-24 w-40 place-items-center text-xs text-slate-400">Đang tải ảnh…</div>
      )}
    </div>
  );
}
