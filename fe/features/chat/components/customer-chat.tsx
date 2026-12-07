"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ImagePlus, Maximize2, MessageCircle, Minimize2, Minus, PackageSearch, Pin, Search, Send, X } from "lucide-react";
import type { Socket } from "socket.io-client";
import { browserApi } from "@/lib/http/browser-api";
import { ensureAuthenticated } from "@/features/auth/services/auth-session.controller";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import type { ChatMessage } from "../chat.types";
import { subscribeChatProductContext, type ChatProductContext } from "../product-context";
import { ChatMessageImage } from "./chat-message-image";
import { getGuestChatSession } from "../guest-session";
import { groupChatMessages } from "../group-chat-messages";
import { createUuid } from "@/lib/utils/uuid";
import { getMediaUrl, getProductSearchSuggestions, type ProductSearchSuggestion } from "@/lib/api/products";

type ChatHistory = {
  conversation: { id: string; status: "OPEN" | "CLOSED"; guestName?: string | null; guestPhone?: string | null } | null;
  messages: ChatMessage[];
  hasMore: boolean;
};

function highlightMatches(value: string, query: string): ReactNode {
  const terms = [...new Set(query.trim().replace(/\s+/g, " ").slice(0, 100).split(" ").filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (!terms.length) return value;
  const escapedTerms = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return value.split(new RegExp(`(${escapedTerms.join("|")})`, "gi")).map((part, index) =>
    index % 2 === 1
      ? <mark key={index} className="rounded-[4px] bg-amber-200 px-0.5 font-bold text-slate-900">{part}</mark>
      : part,
  );
}

export function CustomerChat({ showCallout = true }: { showCallout?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [chatMounted, setChatMounted] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [connected, setConnected] = useState(false);
  const [aiWorking, setAiWorking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState("");
  const [imageFiles, setImageFiles] = useState<Array<{ file: File; preview: string; batchGroupId?: string }>>([]);
  const imageFilesRef = useRef(imageFiles);
  const [sending, setSending] = useState(false);
  const [productContext, setProductContext] = useState<ChatProductContext | null>(null);
  const [requestedProductContext, setRequestedProductContext] = useState("");
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<ProductSearchSuggestion[]>([]);
  const [productSearchLoading, setProductSearchLoading] = useState(false);
  const [productHasMore, setProductHasMore] = useState(false);
  const [productLoadingMore, setProductLoadingMore] = useState(false);
  const [productSearchError, setProductSearchError] = useState("");
  const productSearchVersion = useRef(0);
  const [sendingProductId, setSendingProductId] = useState<string | null>(null);
  const [guestSession, setGuestSession] = useState("");
  const [contactOpen, setContactOpen] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [contactSaved, setContactSaved] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const sendLockRef = useRef(false);
  const token = useAuthStore((state) => state.accessToken);
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const endRef = useRef<HTMLDivElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const savedScrollTopRef = useRef(0);
  const stickToBottomRef = useRef(true);
  const socketRef = useRef<Socket | null>(null);
  const contactConversationRef = useRef<string | null>(null);

  const appendMessage = useCallback((message: ChatMessage) => {
    if (contactConversationRef.current && contactConversationRef.current !== message.conversationId) {
      setContactSaved(false);
      setGuestName("");
      setGuestPhone("");
    }
    contactConversationRef.current = message.conversationId;
    setMessages((previous) => previous.some((item) => item.id === message.id) ? previous : [...previous, message]);
  }, []);

  useEffect(() => subscribeChatProductContext(setProductContext), []);

  useEffect(() => {
    if (!productPickerOpen || productSearch.trim().length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setProductSearchLoading(true);
      setProductSearchError("");
      void getProductSearchSuggestions(productSearch.trim()).then((result) => {
        if (active) {
          setProductResults(result.data ?? []);
          setProductHasMore(result.meta?.hasMore ?? false);
        }
      }).catch((cause) => {
        if (active) {
          setProductResults([]);
          setProductHasMore(false);
          setProductSearchError(cause instanceof Error ? cause.message : "Không tìm được sản phẩm.");
        }
      }).finally(() => {
        if (active) setProductSearchLoading(false);
      });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [productPickerOpen, productSearch]);

  const loadMoreProducts = async () => {
    const version = productSearchVersion.current;
    const nextPage = Math.floor(productResults.length / 8) + 1;
    setProductLoadingMore(true);
    try {
      const result = await getProductSearchSuggestions(productSearch.trim(), undefined, nextPage);
      if (version === productSearchVersion.current) {
        setProductResults((current) => [...current, ...(result.data ?? [])]);
        setProductHasMore(result.meta?.hasMore ?? false);
      }
    } catch (cause) {
      if (version === productSearchVersion.current) {
        setProductSearchError(cause instanceof Error ? cause.message : "Không tải thêm được sản phẩm.");
      }
    } finally {
      if (version === productSearchVersion.current) setProductLoadingMore(false);
    }
  };

  useEffect(() => { imageFilesRef.current = imageFiles; }, [imageFiles]);
  useEffect(() => () => imageFilesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview)), []);

  useEffect(() => {
    if (!open || status === "loading" || (status === "authenticated" && user?.role === "ADMIN")) return;
    let alive = true;
    const isGuest = status !== "authenticated";
    const session = isGuest ? guestSession : "";
    if (isGuest && !session) return;
    const guestHeaders = isGuest ? { "X-Chat-Session": session } : undefined;
    void browserApi<ChatHistory>(isGuest ? "/chat/guest/messages" : "/chat/mine/messages", {
      method: "GET",
      cache: "no-store",
      skipAuth: isGuest,
      skipAuthRefresh: isGuest,
      headers: guestHeaders,
    })
      .then((history) => {
        if (!alive) return;
        setMessages(history.messages);
        contactConversationRef.current = history.conversation?.id ?? history.messages.at(-1)?.conversationId ?? null;
        setHasOlder(history.hasMore);
        if (isGuest) {
          const savedName = history.conversation?.guestName ?? "";
          const savedPhone = history.conversation?.guestPhone ?? "";
          setGuestName(savedName);
          setGuestPhone(savedPhone);
          setContactSaved(Boolean(savedName || savedPhone));
        }
      })
      .catch(
        () =>
          alive && setError("Không tải được lịch sử chat. Vui lòng thử lại."),
      )
      .finally(() => alive && setLoading(false));

    void (async () => {
      const auth = isGuest ? null : await ensureAuthenticated();
      if (!alive || (!isGuest && (auth?.status !== "authenticated" || !auth.accessToken))) return;
      let io: typeof import("socket.io-client").io;
      try {
        ({ io } = await import("socket.io-client"));
      } catch {
        if (alive) setError("Không thể kết nối chat. Vui lòng thử lại.");
        return;
      }
      if (!alive) return;
      const socketUrl =
        process.env.NEXT_PUBLIC_CHAT_SOCKET_URL || window.location.origin;
      const socket = io(`${socketUrl}/chat`, {
        path: "/socket.io",
        auth: isGuest ? { guestToken: session } : { token: auth?.status === "authenticated" ? auth.accessToken : "" },
        transports: ["websocket", "polling"],
      });
      socketRef.current = socket;
      socket.on("connect", () => setConnected(true));
      socket.on("disconnect", () => setConnected(false));
      socket.on("chat:message", (message: ChatMessage) => {
        if (message.visibility !== "CUSTOMER") return;
        if (message.source === "AI_ASSISTANT") setAiWorking(false);
        appendMessage(message);
      });
      socket.on("chat:ai:status", (event: { status?: string }) => setAiWorking(event.status === "working"));
      socket.on("connect_error", () => setConnected(false));
    })();

    return () => {
      alive = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [appendMessage, open, status, token, user?.role, guestSession]);

  useLayoutEffect(() => {
    if (chatMounted && messageListRef.current) {
      messageListRef.current.scrollTop = savedScrollTopRef.current;
    }
  }, [chatMounted]);

  useEffect(() => {
    if (stickToBottomRef.current) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  const chooseImages = (files: File[]) => {
    const valid = files.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 5 * 1024 * 1024);
    const capacity = Math.max(0, 5 - imageFiles.length);
    if (valid.length !== files.length) setError("Chỉ nhận ảnh JPG, PNG hoặc WebP tối đa 5 MB mỗi ảnh.");
    else if (valid.length > capacity) setError("Mỗi lượt gửi tối đa 5 ảnh.");
    else setError("");
    const batchGroupId = imageFiles.find((item) => item.batchGroupId)?.batchGroupId;
    const added = valid.slice(0, capacity).map((file) => ({ file, preview: URL.createObjectURL(file), ...(batchGroupId ? { batchGroupId } : {}) }));
    if (added.length) setImageFiles((current) => [...current, ...added]);
  };

  const clearImage = useCallback(() => {
    imageFilesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview));
    setImageFiles([]);
  }, []);

  const removeImage = (index: number) => {
    const item = imageFilesRef.current[index];
    if (item) URL.revokeObjectURL(item.preview);
    setImageFiles((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const send = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const content = input.trim();
      if ((!content && !imageFiles.length) || content.length > 3500 || sending || sendLockRef.current) return;
      sendLockRef.current = true;
      if (imageFiles.length) {
        setSending(true);
        setError("");
        const batchGroupId = imageFiles.find((item) => item.batchGroupId)?.batchGroupId ?? (imageFiles.length > 1 ? createUuid() : undefined);
        const sendingImages = imageFiles.map((item) => ({ ...item, ...(batchGroupId ? { batchGroupId } : {}) }));
        if (batchGroupId) setImageFiles(sendingImages);
        const sentIds: string[] = [];
        try {
          const isGuest = status !== "authenticated";
          for (const [index, item] of sendingImages.entries()) {
            const form = new FormData();
            form.append("file", item.file);
            form.append("content", index === 0 ? content : "");
            if (item.batchGroupId) form.append("batchGroupId", item.batchGroupId);
            const message = await browserApi<ChatMessage>(isGuest ? "/chat/guest/messages/image" : "/chat/mine/messages/image", { method: "POST", body: form, skipAuth: isGuest, skipAuthRefresh: isGuest, headers: isGuest ? { "X-Chat-Session": guestSession } : undefined });
            sentIds.push(item.preview);
            appendMessage(message);
          }
          setInput("");
          clearImage();
        } catch (cause) {
          if (sentIds.length) setInput("");
          const sentSet = new Set(sentIds);
          imageFilesRef.current.filter(({ preview }) => sentSet.has(preview)).forEach(({ preview }) => URL.revokeObjectURL(preview));
          setImageFiles((current) => current.filter(({ preview }) => !sentSet.has(preview)));
          setError(sentIds.length ? `Đã gửi ${sentIds.length}/${imageFiles.length} ảnh. ${cause instanceof Error ? cause.message : "Vui lòng thử lại ảnh còn lại."}` : cause instanceof Error ? cause.message : "Không gửi được ảnh. Vui lòng thử lại.");
        } finally {
          setSending(false);
          sendLockRef.current = false;
        }
        return;
      }
      if (status !== "authenticated") {
        setSending(true);
        setError("");
        try {
          const message = await browserApi<ChatMessage>("/chat/guest/messages", {
            method: "POST",
            skipAuth: true,
            skipAuthRefresh: true,
            headers: { "X-Chat-Session": guestSession },
            body: JSON.stringify({ content }),
          });
          appendMessage(message);
          setInput("");
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Không gửi được tin nhắn.");
        } finally {
          setSending(false);
          sendLockRef.current = false;
        }
        return;
      }
      if (!socketRef.current?.connected) {
        sendLockRef.current = false;
        return;
      }
      socketRef.current.emit("chat:send", { content });
      setInput("");
      sendLockRef.current = false;
    },
    [appendMessage, clearImage, imageFiles, input, sending, status, guestSession],
  );

  const requestProductAdvice = async () => {
    if (!productContext) return;
    const contextKey = `${productContext.id}:${productContext.variantId ?? ""}`;
    if (requestedProductContext === contextKey) return;
    setSending(true);
    setError("");
    try {
      const isGuest = status !== "authenticated";
      const message = await browserApi<ChatMessage>(isGuest ? "/chat/guest/messages/product-advice" : "/chat/mine/messages/product-advice", {
        method: "POST",
        skipAuth: isGuest,
        skipAuthRefresh: isGuest,
        headers: isGuest ? { "X-Chat-Session": guestSession } : undefined,
        body: JSON.stringify({ productId: productContext.id, variantId: productContext.variantId ?? undefined }),
      });
      appendMessage(message);
      setRequestedProductContext(contextKey);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không gửi được yêu cầu tư vấn.");
    } finally {
      setSending(false);
    }
  };

  const sendProduct = async (product: ProductSearchSuggestion) => {
    if (sendingProductId) return;
    setSendingProductId(product.id);
    setError("");
    try {
      const isGuest = status !== "authenticated";
      const message = await browserApi<ChatMessage>(isGuest ? "/chat/guest/messages/product-advice" : "/chat/mine/messages/product-advice", {
        method: "POST",
        skipAuth: isGuest,
        skipAuthRefresh: isGuest,
        headers: isGuest ? { "X-Chat-Session": guestSession } : undefined,
        body: JSON.stringify({ productId: product.id }),
      });
      appendMessage(message);
      setProductPickerOpen(false);
      setProductSearch("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không gửi được sản phẩm. Vui lòng thử lại.");
    } finally {
      setSendingProductId(null);
    }
  };
  const loadOlder = async () => {
    const cursor = messages[0]?.id;
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await browserApi<ChatHistory>(
        `${status === "authenticated" ? "/chat/mine/messages" : "/chat/guest/messages"}?before=${encodeURIComponent(cursor)}`,
        { cache: "no-store", skipAuth: status !== "authenticated", skipAuthRefresh: status !== "authenticated", headers: status !== "authenticated" ? { "X-Chat-Session": guestSession } : undefined },
      );
      setMessages((current) => [...older.messages, ...current]);
      setHasOlder(older.hasMore);
    } catch {
      setError("Không tải thêm được lịch sử chat.");
    } finally {
      setLoadingOlder(false);
    }
  };
  const saveGuestContact = async () => {
    try {
      await browserApi("/chat/guest/contact", {
        method: "PATCH",
        skipAuth: true,
        skipAuthRefresh: true,
        headers: { "X-Chat-Session": guestSession },
        body: JSON.stringify({ name: guestName || undefined, phone: guestPhone || undefined }),
      });
      setContactSaved(true);
      setContactOpen(false);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được thông tin liên hệ.");
    }
  };
  const openChat = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    if (!open) {
      setLoading(true);
      if (status !== "authenticated") setGuestSession(getGuestChatSession());
    }
    setChatMounted(true);
    setOpen(true);
  };
  const closeChat = () => {
    setOpen(false);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setChatMounted(false), 200);
  };
  const toggleOpen = () => open ? closeChat() : openChat();

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  if (user?.role === "ADMIN") return null;
  if (status === "loading") return null;

  return (
    <>
      {chatMounted && <div aria-hidden="true" className={`chat-smoke fixed bottom-24 right-20 z-[79] h-[min(500px,calc(100dvh-7rem))] w-[min(340px,calc(100vw-6rem))] sm:right-20 sm:w-[min(340px,calc(100vw-6rem))] ${expanded ? "md:h-[min(780px,calc(100dvh-8rem))] md:w-[min(760px,calc(100vw-7rem))]" : ""} ${open ? "chat-smoke-open" : "chat-smoke-close"}`} />}
      {chatMounted && (
        <section
          className={`chat-panel fixed bottom-24 right-20 z-[80] flex h-[min(500px,calc(100dvh-7rem))] w-[min(340px,calc(100vw-6rem))] flex-col overflow-hidden rounded-[4px] border border-slate-200 bg-white shadow-[0_20px_70px_rgba(15,23,42,0.22)] ring-1 ring-black/5 sm:right-20 sm:w-[min(340px,calc(100vw-6rem))] ${expanded ? "md:h-[min(780px,calc(100dvh-8rem))] md:w-[min(760px,calc(100vw-7rem))]" : ""}`}
          aria-label="Chat hỗ trợ PNTECH"
          data-chat-open={open}
          aria-hidden={!open}
          inert={!open}
        >
          <header className="flex shrink-0 items-center justify-between bg-vnx-navy px-4 py-4 text-white sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[4px] bg-white/10 ring-1 ring-white/15">
                <MessageCircle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate font-semibold">Hỗ trợ PNTECH</h2>
                <p className="mt-1 flex items-center gap-2 text-xs text-[#e8ece3]">
                  <span
                    className={`h-2 w-2 rounded-[4px] ${connected ? "bg-emerald-400" : "bg-amber-300"}`}
                  />
                  {connected ? "Đang trực tuyến" : "Đang kết nối lại"}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-label={expanded ? "Thu nhỏ khung chat" : "Phóng to khung chat"}
                title={expanded ? "Thu nhỏ" : "Phóng to"}
                className="hidden h-9 w-9 cursor-pointer place-items-center rounded-[4px] text-white/80 hover:bg-white/10 hover:text-white md:grid"
              >
                {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
              <button
                onClick={closeChat}
                aria-label="Thu nhỏ khung chat"
                className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-[4px] text-white/80 hover:bg-white/10 hover:text-white"
              >
                <Minus size={18} />
              </button>
            </div>
          </header>
          {productContext && (
            <div className="shrink-0 border-b border-[#e1e6dc] bg-[#f1f0e8]/80 p-3">
              <div className="flex items-center gap-2">
                <Pin size={14} className="shrink-0 text-vnx-primary" />
                <span className="text-xs font-bold uppercase tracking-wide text-vnx-primary">Sản phẩm đang ghim</span>
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                {productContext.imageStorageKey && <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[4px] border border-slate-100 bg-white"><Image src={getMediaUrl(productContext.imageStorageKey)} alt="" fill sizes="44px" className="object-contain" /></div>}
                <div className="min-w-0 flex-1"><p className="line-clamp-1 text-xs font-semibold text-slate-800">{productContext.name}</p><p className="mt-0.5 truncate text-xs text-slate-500">{productContext.variantLabel ?? "Chưa chọn phiên bản"}</p></div>
              </div>
              <button type="button" disabled={sending || requestedProductContext === `${productContext.id}:${productContext.variantId ?? ""}`} onClick={() => void requestProductAdvice()} className="mt-2 h-8 w-full cursor-pointer rounded-[4px] bg-vnx-primary px-3 text-xs font-semibold text-white transition hover:bg-vnx-primary-hover disabled:cursor-default disabled:opacity-60">
                {requestedProductContext === `${productContext.id}:${productContext.variantId ?? ""}` ? "Đã gửi yêu cầu tư vấn" : "Tư vấn sản phẩm này"}
              </button>
            </div>
          )}
          <div
            ref={messageListRef}
            onScroll={(event) => {
              const element = event.currentTarget;
              savedScrollTopRef.current = element.scrollTop;
              stickToBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72;
            }}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-slate-50/80 p-3 sm:p-5"
          >
            {hasOlder && (
              <button
                onClick={() => void loadOlder()}
                disabled={loadingOlder}
                className="mx-auto block rounded-[4px] bg-white px-3 py-1.5 text-xs font-medium text-vnx-primary shadow-sm hover:bg-[#e8ece3] disabled:opacity-50 cursor-pointer"
              >
                {loadingOlder ? "Đang tải…" : "Tải tin nhắn cũ hơn"}
              </button>
            )}
            {loading && (
              <p className="rounded-[4px] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 shadow-sm">
                Đang tải hội thoại…
              </p>
            )}
            {!loading && messages.length === 0 && (
              <div className="flex min-h-52 flex-col items-center justify-center rounded-[4px] border border-dashed border-slate-200 bg-white px-6 py-8 text-center">
                <span className="mb-3 grid h-12 w-12 place-items-center rounded-[4px] bg-[#e8ece3] text-vnx-primary">
                  <MessageCircle className="h-5 w-5" />
                </span>
                <p className="font-semibold text-slate-800">Xin chào!</p>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  Gửi câu hỏi của bạn, đội ngũ PNTECH sẽ phản hồi tại đây.
                </p>
              </div>
            )}
            {groupChatMessages(messages).map((group) => {
              const message = group[0];
              const grouped = group.length > 1;
              return <div key={message.batchGroupId ?? message.id} className={`flex ${message.source === "WEB_CUSTOMER" ? "justify-end" : "justify-start"}`}>
                <div className={`min-w-0 max-w-[85%] rounded-[4px] px-4 py-3 text-sm leading-6 shadow-sm ${message.source === "WEB_CUSTOMER" ? "rounded-br-md bg-vnx-primary text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-800"}`}>
                  <p className="mb-1 text-xs font-semibold opacity-75">{message.senderName}</p>
                  {grouped && !expanded && <p className="mb-1 flex items-center justify-end gap-1 text-xs text-slate-400">Cuộn ngang để xem thêm <ArrowRight size={12} /></p>}
                  <div className={grouped ? `flex min-w-0 max-w-full gap-2 ${expanded ? "overflow-x-auto overscroll-x-contain pb-1 snap-x snap-mandatory md:grid md:grid-cols-2 md:overflow-visible md:pb-0" : "overflow-x-auto overscroll-x-contain pb-1 snap-x snap-mandatory"}` : "space-y-1"}>
                    {group.map((item) => <div key={item.id} className={grouped ? `w-[84%] min-w-[160px] max-w-[220px] shrink-0 snap-start rounded-[4px] bg-white/10 p-1.5 ${expanded ? "md:w-auto md:min-w-0 md:max-w-none" : ""}` : ""}>
                      {item.content.trim() !== "Đã gửi một hình ảnh." && !item.productContext && <p className="whitespace-pre-wrap break-words">{item.content}</p>}
                      {item.productContext && <div className="mt-2 rounded-[4px] border border-slate-200 bg-white p-2.5 text-slate-800">
                        {!grouped && <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-vnx-primary"><Pin size={12} /> Sản phẩm được ghim</p>}
                        <div className="flex items-center gap-2.5">
                          {item.productContext.imageStorageKey && <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[4px] bg-slate-50"><Image src={getMediaUrl(item.productContext.imageStorageKey)} alt="" fill sizes="40px" className="object-contain" /></div>}
                          <div className="min-w-0"><p className="line-clamp-2 text-xs font-semibold">{item.productContext.name}</p><p className="mt-0.5 truncate text-xs text-slate-500">{item.productContext.variantLabel ?? "Khách có thể chọn phiên bản trên trang sản phẩm"}</p>{item.productContext.variantPrice != null && <p className="mt-1 text-xs font-semibold text-rose-600">{new Intl.NumberFormat("vi-VN").format(Number(item.productContext.variantPrice))} ₫</p>}{item.productContext.variantComparePrice != null && <del className="block text-xs text-slate-400">{new Intl.NumberFormat("vi-VN").format(Number(item.productContext.variantComparePrice))} ₫</del>}</div>
                        </div>
                        <Link href={`/${item.productContext.slug}/`} target="_blank" className="mt-2 inline-flex min-h-7 items-center rounded-[4px] border border-[#d4dbd2] px-2 text-xs font-semibold text-vnx-primary hover:bg-[#e8ece3]">Xem sản phẩm</Link>
                      </div>}
                      {item.imageStorageKey && <ChatMessageImage messageId={item.id} alt="Ảnh gửi trong hội thoại" guestSession={status !== "authenticated" ? guestSession : undefined} />}
                    </div>)}
                  </div>
                  <time className="mt-1 block text-right text-xs opacity-70">{new Date(group[group.length - 1].createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</time>
                </div>
              </div>;
            })}
            {aiWorking && (
              <div className="mb-3 flex justify-start" role="status" aria-live="polite">
                <div className="max-w-[85%] rounded-[4px] bg-[#f1f3ee] px-3 py-2 text-xs text-slate-600">
                  Trợ lý AI đã tiếp nhận tin nhắn. Bạn vui lòng đợi trong giây lát nhé…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
          {error && (
            <p role="alert" className="px-4 pt-2 text-xs text-red-600">
              {error}
            </p>
          )}
          <form onSubmit={(event) => void send(event)} onPaste={(event) => { const file = Array.from(event.clipboardData.items).find((item) => item.type.startsWith("image/"))?.getAsFile(); if (file) { event.preventDefault(); chooseImages([file]); } }} className="shrink-0 border-t border-slate-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
            {status !== "authenticated" && messages.length > 0 && !contactSaved && (
              contactOpen ? (
                <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input value={guestName} onChange={(event) => setGuestName(event.target.value)} maxLength={100} placeholder="Tên (không bắt buộc)" aria-label="Tên liên hệ không bắt buộc" className="h-9 min-w-0 rounded-[4px] border border-slate-200 px-2 text-xs outline-none focus:border-vnx-primary" />
                  <input value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} maxLength={24} placeholder="Số điện thoại" aria-label="Số điện thoại không bắt buộc" className="h-9 min-w-0 rounded-[4px] border border-slate-200 px-2 text-xs outline-none focus:border-vnx-primary" />
                  <button type="button" onClick={() => setContactOpen(false)} className="h-8 cursor-pointer text-xs text-slate-500">Để sau</button>
                  <button type="button" onClick={() => void saveGuestContact()} disabled={!guestName.trim() && !guestPhone.trim()} className="h-8 cursor-pointer rounded-[4px] bg-[#e8ece3] text-xs font-semibold text-vnx-primary disabled:opacity-50">Lưu liên hệ</button>
                </div>
              ) : (
                <button type="button" onClick={() => setContactOpen(true)} className="mb-2 cursor-pointer text-left text-xs font-medium text-vnx-primary hover:underline">Để lại tên hoặc số điện thoại để Admin tiện phản hồi (không bắt buộc)</button>
              )
            )}
            {!!imageFiles.length && <div className="mb-3 flex gap-2 overflow-x-auto rounded-[4px] border border-slate-200 bg-slate-50 p-2">{imageFiles.map((item, index) => <div key={item.preview} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[4px] bg-white"><Image src={item.preview} alt={`Ảnh ${index + 1} sắp gửi`} fill sizes="56px" className="object-contain" unoptimized /><button type="button" aria-label={`Bỏ ảnh ${index + 1}`} onClick={() => removeImage(index)} className="absolute right-0.5 top-0.5 grid h-5 w-5 cursor-pointer place-items-center rounded-[4px] bg-white/90 text-slate-600"><X size={12} /></button></div>)}</div>}
            {productPickerOpen && <div className="mb-2 w-full overflow-hidden rounded-[4px] border border-slate-200 bg-white text-slate-800 shadow-sm">
              <div className="border-b border-slate-100 p-3">
                <div className="mb-2 flex items-center justify-between gap-2"><p className="text-xs font-semibold">Chọn sản phẩm muốn hỏi</p><button type="button" onClick={() => { ++productSearchVersion.current; setProductPickerOpen(false); setProductSearch(""); setProductResults([]); setProductHasMore(false); setProductLoadingMore(false); setProductSearchError(""); }} aria-label="Đóng danh sách sản phẩm" className="grid h-7 w-7 cursor-pointer place-items-center rounded-[4px] text-slate-500 hover:bg-slate-100"><X size={15} /></button></div>
                <div className="relative"><Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><input autoFocus value={productSearch} onChange={(event) => { ++productSearchVersion.current; const query = event.target.value; setProductSearch(query); setProductResults([]); setProductHasMore(false); setProductLoadingMore(false); setProductSearchError(""); }} placeholder="Tìm tên hoặc mã sản phẩm" aria-label="Tìm sản phẩm" className="h-9 w-full rounded-[4px] border border-slate-300 pl-8 pr-3 text-xs outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#d4dbd2]" /></div>
              </div>
              <div className="max-h-[min(12rem,28dvh)] overflow-y-auto p-1.5 md:max-h-[min(16rem,32dvh)]">
                {productSearch.trim().length < 2 ? <p className="px-3 py-4 text-center text-xs text-slate-500">Nhập ít nhất 2 ký tự để tìm sản phẩm.</p> : productSearchLoading ? <p className="px-3 py-4 text-center text-xs text-slate-500">Đang tìm sản phẩm…</p> : productSearchError ? <p role="alert" className="px-3 py-4 text-center text-xs text-rose-600">{productSearchError}</p> : productResults.length ? <>{productResults.map((product) => <div key={product.id} className="flex items-center gap-2 rounded-[4px] p-2 hover:bg-slate-50">
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-50">{product.imageStorageKey && <Image src={getMediaUrl(product.imageStorageKey)} alt={product.imageAlt ?? ""} fill sizes="40px" className="object-contain" />}</div>
                  <div className="min-w-0 flex-1"><p className="line-clamp-2 text-xs font-medium">{highlightMatches(product.name, productSearch)}</p><p className="mt-0.5 truncate text-xs text-slate-500">{product.brandName ? <>{highlightMatches(product.brandName, productSearch)} · </> : null}{product.pricingMode === "FIXED" && product.price ? `${new Intl.NumberFormat("vi-VN").format(Number(product.price))} ₫` : "Liên hệ"}</p></div>
                  <button type="button" onClick={() => void sendProduct(product)} disabled={sendingProductId !== null || (status !== "authenticated" && !guestSession)} className="h-8 shrink-0 cursor-pointer rounded-[4px] bg-vnx-primary px-3 text-xs font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60">{sendingProductId === product.id ? "Đang gửi…" : "Gửi"}</button>
                </div>)}{productHasMore && <button type="button" onClick={() => void loadMoreProducts()} disabled={productLoadingMore} className="w-full cursor-pointer rounded-[4px] px-3 py-2 text-xs font-semibold text-vnx-primary hover:bg-[#e8ece3] disabled:cursor-wait disabled:opacity-60">{productLoadingMore ? "Đang tải thêm…" : "Tải thêm sản phẩm"}</button>}</> : <p className="px-3 py-4 text-center text-xs text-slate-500">Không tìm thấy sản phẩm đang bán.</p>}
              </div>
            </div>}
            <div className="flex items-center gap-2">
            <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(event) => { chooseImages(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
            <div className="relative shrink-0">
              <button type="button" onClick={() => { ++productSearchVersion.current; setProductPickerOpen((value) => !value); setProductSearch(""); setProductResults([]); setProductHasMore(false); setProductLoadingMore(false); setProductSearchError(""); }} aria-label="Chọn sản phẩm gửi trong chat" aria-expanded={productPickerOpen} title="Tìm sản phẩm" className={`grid h-11 w-11 cursor-pointer place-items-center rounded-[4px] border ${productPickerOpen ? "border-[#b9c6b5] bg-[#e8ece3] text-vnx-primary" : "border-slate-200 text-slate-600 hover:border-[#d4dbd2] hover:bg-[#e8ece3] hover:text-vnx-primary"}`}><PackageSearch size={18} /></button>
            </div>
            <button type="button" onClick={() => imageInputRef.current?.click()} aria-label="Đính kèm ảnh" title="Đính kèm ảnh (hoặc dán ảnh)" className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-[4px] border border-slate-200 text-slate-600 hover:border-[#d4dbd2] hover:bg-[#e8ece3] hover:text-vnx-primary"><ImagePlus size={18} /></button>
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={3500}
              placeholder="Nhập tin nhắn…"
              className="h-11 min-w-0 flex-1 rounded-[4px] border border-slate-200 bg-slate-50 px-4 text-sm outline-none focus:border-vnx-primary focus:bg-white"
            />
            <button
              type="submit"
              disabled={(!input.trim() && !imageFiles.length) || sending || (status === "authenticated" && !connected && !imageFiles.length)}
              aria-label="Gửi tin nhắn"
              className="flex h-11 w-11 items-center justify-center rounded-[4px] bg-vnx-primary text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {sending ? <span className="text-xs">…</span> : <Send size={17} />}
            </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">Có thể chọn ảnh hoặc dán ảnh chụp màn hình · tối đa 5 MB</p>
          </form>
        </section>
      )}
      <div className="relative">
        {!open && showCallout && (
          <span className="chat-callout pointer-events-none absolute right-[54px] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-[4px] border border-[#d4dbd2] bg-white text-xs font-bold text-vnx-navy shadow-[0_5px_18px_rgba(15,23,42,0.16)] after:absolute after:-right-1 after:top-1/2 after:h-2 after:w-2 after:-translate-y-1/2 after:rotate-45 after:border-r after:border-t after:border-[#d4dbd2] after:bg-white sm:right-[62px]">
            <span className="chat-callout-text">Chat với chúng tôi</span>
          </span>
        )}
        <button
          onClick={toggleOpen}
          aria-label={open ? "Thu nhỏ chat" : "Mở chat với PNTECH"}
          title={open ? "Thu nhỏ chat" : "Chat với PNTECH"}
          className="relative z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-[4px] border-2 border-white bg-[#a8e63b] text-[#1b2618] shadow-[0_0_0_1px_rgba(41,60,51,0.45),0_8px_24px_rgba(15,23,42,0.32)] transition hover:bg-[#c4ed70] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#a8b7a1] sm:h-11 sm:w-11"
        >
          {open ? <Minus className="h-4 w-4 sm:h-5 sm:w-5" /> : <MessageCircle className="contact-chat-mark h-4 w-4 sm:h-5 sm:w-5" />}
        </button>
      </div>
    </>
  );
}
