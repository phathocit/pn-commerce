"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Search,
  Send,
  RefreshCw,
  LockKeyhole,
  LockKeyholeOpen,
  MessageCircle,
  ArrowLeft,
  ImagePlus,
  Info,
  Pin,
  MoreVertical,
  X,
  PackageSearch,
  Sparkles,
  ArrowRightLeft,
  Check,
} from "lucide-react";
import Image from "next/image";
import { io, type Socket } from "socket.io-client";
import { browserApi } from "@/lib/http/browser-api";
import { AdminLoadingPanel } from "@/components/shared/route-skeletons";
import { ensureAuthenticated } from "@/features/auth/services/auth-session.controller";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import type { ChatConversation, ChatMessage } from "@/features/chat/chat.types";
import { ChatMessageImage } from "@/features/chat/components/chat-message-image";
import { groupChatMessages } from "@/features/chat/group-chat-messages";
import { createUuid } from "@/lib/utils/uuid";
import { getMediaUrl, getProductSearchSuggestions, type ProductSearchSuggestion } from "@/lib/api/products";
import { getAdminProduct, type AdminProduct } from "@/lib/api/admin";
import { ProductAdviceModal } from "./product-advice-modal";
import { getAdminCustomer } from "@/lib/api/admin-users";

type ConversationList = ChatConversation[];
type TransferAdmin = { id: string; fullName: string; email: string };
type MessageList = {
  conversation: { id: string } | null;
  messages: ChatMessage[];
  hasMore: boolean;
};
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join("").toUpperCase() || "KH";
const compactAdminName = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length > 2 ? `${parts[0]} ${parts[parts.length - 1]}` : name;
};
const syncConversationUrl = (id: string | null) => {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("conversationId", id);
  else url.searchParams.delete("conversationId");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
};
const formatConversationTime = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayDifference = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  const dateLabel = dayDifference === 0
    ? "Hôm nay"
    : dayDifference === 1
      ? "Hôm qua"
      : date.toLocaleDateString("vi-VN", {
          day: "2-digit",
          month: "2-digit",
          ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}),
        });
  return `${dateLabel} · ${date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
};
type AdminVariant = NonNullable<AdminProduct["variants"]>[number];
const adminVariantLabel = (variant: AdminVariant) => variant.optionValues?.length
  ? variant.optionValues.map(({ value }) => `${value.option.name}: ${value.value}`).join(" · ")
  : variant.sku || "Phiên bản mặc định";
const formatVnd = (value: string | number) => `${new Intl.NumberFormat("vi-VN").format(Number(value))} ₫`;

export default function AdminChatPage() {
  const [items, setItems] = useState<ChatConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoadedFor, setMessagesLoadedFor] = useState<string | null>(
    null,
  );
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "OPEN" | "CLOSED">(
    "ALL",
  );
  const [draft, setDraft] = useState("");
  const [imageFiles, setImageFiles] = useState<Array<{ file: File; preview: string; batchGroupId?: string }>>([]);
  const imageFilesRef = useRef(imageFiles);
  const [sending, setSending] = useState(false);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<ProductSearchSuggestion[]>([]);
  const [productSearchLoading, setProductSearchLoading] = useState(false);
  const [productSearchError, setProductSearchError] = useState("");
  const [productDetails, setProductDetails] = useState<Record<string, AdminProduct>>({});
  const [variantPickerProductId, setVariantPickerProductId] = useState<string | null>(null);
  const [selectedVariantIds, setSelectedVariantIds] = useState<Record<string, string>>({});
  const [productDetailLoadingId, setProductDetailLoadingId] = useState<string | null>(null);
  const [productDetailError, setProductDetailError] = useState("");
  const [sendingProductId, setSendingProductId] = useState<string | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [sendingSelectedProducts, setSendingSelectedProducts] = useState(false);
  const [sentProducts, setSentProducts] = useState<Record<string, boolean>>({});
  const imageInputRef = useRef<HTMLInputElement>(null);
  const productPickerRef = useRef<HTMLDivElement>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferAdmins, setTransferAdmins] = useState<TransferAdmin[]>([]);
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferAdminsLoading, setTransferAdminsLoading] = useState(false);
  const [transferAction, setTransferAction] = useState<"request" | "accept" | "cancel" | null>(null);
  const [productPreview, setProductPreview] = useState<{ productId: string; variantId: string | null } | null>(null);
  const [customerInfoOpen, setCustomerInfoOpen] = useState(true);
  const [pinnedConversationIds, setPinnedConversationIds] = useState<string[]>([]);
  const [openConversationMenuId, setOpenConversationMenuId] = useState<string | null>(null);
  const [closingConversationMenuIds, setClosingConversationMenuIds] = useState<Set<string>>(new Set());
  const openConversationMenuRef = useRef<HTMLDivElement>(null);
  const [customerOrders, setCustomerOrders] = useState<
    | { customerId: string; status: "ready"; count: number; totalSpent: number }
    | { customerId: string; status: "error" }
    | null
  >(null);
  const token = useAuthStore((state) => state.accessToken);
  const currentAdminId = useAuthStore((state) => state.user?.id);
  const socketRef = useRef<Socket | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const selectedIdRef = useRef<string | null>(null);
  const sentProductTimersRef = useRef(new Map<string, number>());
  const deepLinkAppliedRef = useRef(false);

  const closeConversationMenu = useCallback(() => {
    if (!openConversationMenuId) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setOpenConversationMenuId(null);
      return;
    }
    setClosingConversationMenuIds((current) => new Set(current).add(openConversationMenuId));
    setOpenConversationMenuId(null);
  }, [openConversationMenuId]);

  useEffect(() => {
    if (!productPickerOpen || productSearch.trim().length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setProductSearchLoading(true);
      setProductSearchError("");
      void getProductSearchSuggestions(productSearch.trim()).then((result) => {
        if (active) setProductResults(result.data ?? []);
      }).catch((cause) => {
        if (active) {
          setProductResults([]);
          setProductSearchError(cause instanceof Error ? cause.message : "Không tìm được sản phẩm.");
        }
      }).finally(() => {
        if (active) setProductSearchLoading(false);
      });
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [productPickerOpen, productSearch]);

  useEffect(() => {
    if (!productPickerOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !productPickerRef.current?.contains(event.target))
        setProductPickerOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [productPickerOpen]);

  useEffect(() => { imageFilesRef.current = imageFiles; }, [imageFiles]);
  useEffect(() => () => imageFilesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview)), []);
  useEffect(() => () => sentProductTimersRef.current.forEach((timer) => window.clearTimeout(timer)), []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        const saved = JSON.parse(localStorage.getItem("admin-chat:pinned-conversations") ?? "[]");
        if (Array.isArray(saved) && saved.every((id) => typeof id === "string")) setPinnedConversationIds(saved);
      } catch {
        localStorage.removeItem("admin-chat:pinned-conversations");
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!openConversationMenuId) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !openConversationMenuRef.current?.contains(event.target)) {
        closeConversationMenu();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [openConversationMenuId, closeConversationMenu]);

  const clearImage = () => {
    imageFilesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview));
    setImageFiles([]);
  };

  const chooseImages = (files: File[]) => {
    const valid = files.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 5 * 1024 * 1024);
    const capacity = Math.max(0, 5 - imageFiles.length);
    const batchGroupId = imageFiles.find((item) => item.batchGroupId)?.batchGroupId;
    const added = valid.slice(0, capacity).map((file) => ({ file, preview: URL.createObjectURL(file), ...(batchGroupId ? { batchGroupId } : {}) }));
    if (added.length) setImageFiles((current) => [...current, ...added]);
    setError(valid.length !== files.length ? "Chỉ nhận ảnh JPG, PNG hoặc WebP tối đa 5 MB mỗi ảnh." : valid.length > capacity ? "Mỗi lượt gửi tối đa 5 ảnh." : "");
  };

  const removeImage = (index: number) => {
    const item = imageFilesRef.current[index];
    if (item) URL.revokeObjectURL(item.preview);
    setImageFiles((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const selectConversation = (id: string | null) => {
    setTransferDialogOpen(false);
    clearImage();
    setCustomerInfoOpen(true);
    setSelectedProductIds([]);
    setSelectedVariantIds({});
    setVariantPickerProductId(null);
    setProductPickerOpen(false);
    setSelectedId(id);
    syncConversationUrl(id);
  };

  const loadConversations = useCallback(async () => {
    try {
      const query = new URLSearchParams();
      if (search.trim()) query.set("q", search.trim());
      if (statusFilter !== "ALL") query.set("status", statusFilter);
      const result = await browserApi<ConversationList>(
        `/chat/admin/conversations?${query}`,
        { cache: "no-store" },
      );
      setItems(result);
      setError("");
      if (!deepLinkAppliedRef.current) {
        deepLinkAppliedRef.current = true;
        const requested = new URLSearchParams(window.location.search).get("conversationId");
        const requestedConversation = result.find((item) => item.id === requested);
        if (requestedConversation) {
          setSelectedId(requestedConversation.id);
        } else if (!selectedIdRef.current && result.length) {
          setSelectedId(result[0].id);
          syncConversationUrl(result[0].id);
        } else if (!selectedIdRef.current && !result.length) {
          syncConversationUrl(null);
        }
      }
    } catch {
      setError("Không tải được danh sách hội thoại.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  const loadMessages = useCallback(async (id: string) => {
    try {
      const result = await browserApi<MessageList>(
        `/chat/admin/conversations/${id}/messages`,
        { cache: "no-store" },
      );
      setMessages(result.messages);
      setMessagesLoadedFor(id);
      setHasOlder(result.hasMore);
      setItems((previous) =>
        previous.map((item) =>
          item.id === id
            ? { ...item, adminReadAt: new Date().toISOString(), unread: false }
            : item,
        ),
      );
    } catch {
      setError("Không tải được lịch sử hội thoại.");
    }
  }, []);

  const loadOlderMessages = async (id: string) => {
    const cursor = messages[0]?.id;
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await browserApi<MessageList>(
        `/chat/admin/conversations/${id}/messages?before=${encodeURIComponent(cursor)}`,
        { cache: "no-store" },
      );
      setMessages((current) => [...result.messages, ...current]);
      setHasOlder(result.hasMore);
    } catch {
      setError("Không tải thêm được lịch sử hội thoại.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const selected = useMemo(
    () => items.find((item) => item.id === selectedId) ?? null,
    [items, selectedId],
  );
  const selectedCustomerOrders = selected?.customer.id === customerOrders?.customerId ? customerOrders : null;
  const canSendToSelected = Boolean(selected && (selected.channel === "FACEBOOK" || (selected.assignedAdminId === currentAdminId && selected.controlMode !== "AI_ACTIVE")));
  const displayedItems = useMemo(
    () => [...items].sort((a, b) => Number(pinnedConversationIds.includes(b.id)) - Number(pinnedConversationIds.includes(a.id)) || new Date(b.lastMessageAt ?? 0).getTime() - new Date(a.lastMessageAt ?? 0).getTime()),
    [items, pinnedConversationIds],
  );

  const togglePinnedConversation = (id: string) => {
    const next = pinnedConversationIds.includes(id)
      ? pinnedConversationIds.filter((pinnedId) => pinnedId !== id)
      : [...pinnedConversationIds, id];
    localStorage.setItem("admin-chat:pinned-conversations", JSON.stringify(next));
    setPinnedConversationIds(next);
  };

  const updateConversationStatus = async (conversation: ChatConversation) => {
    const status = conversation.status === "OPEN" ? "CLOSED" : "OPEN";
    try {
      await browserApi(`/chat/admin/conversations/${conversation.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadConversations();
    } catch {
      setError("Không thể cập nhật trạng thái hội thoại.");
    }
  };

  const updateConversationControl = async (path: string, body?: unknown) => {
    if (!selected || selected.channel === "FACEBOOK") return;
    try {
      const state = await browserApi<Partial<ChatConversation>>(`/chat/admin/conversations/${selected.id}/${path}`, {
        method: path === "control-mode" ? "PATCH" : "POST",
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setItems((current) => current.map((item) => item.id === selected.id ? { ...item, ...state } : item));
      await loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không cập nhật được trạng thái hội thoại.");
    }
  };

  const openTransferDialog = async () => {
    setTransferTargetId("");
    setTransferDialogOpen(true);
    setTransferAdminsLoading(true);
    setError("");
    try {
      const admins = await browserApi<TransferAdmin[]>("/chat/admin/staff", { cache: "no-store" });
      setTransferAdmins(admins.filter((admin) => admin.id !== currentAdminId));
    } catch (cause) {
      setTransferDialogOpen(false);
      setError(cause instanceof Error ? cause.message : "Không tải được danh sách nhân viên.");
    } finally {
      setTransferAdminsLoading(false);
    }
  };

  const requestConversationTransfer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !transferTargetId || transferAction) return;
    setTransferAction("request");
    setError("");
    try {
      await browserApi(`/chat/admin/conversations/${selected.id}/transfer`, {
        method: "POST",
        body: JSON.stringify({ targetAdminId: transferTargetId }),
      });
      setTransferDialogOpen(false);
      await loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không gửi được yêu cầu chuyển giao.");
    } finally {
      setTransferAction(null);
    }
  };

  const acceptConversationTransfer = async () => {
    if (!selected || transferAction) return;
    setTransferAction("accept");
    setError("");
    try {
      await browserApi(`/chat/admin/conversations/${selected.id}/transfer/accept`, { method: "POST" });
      await loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không nhận được hội thoại chuyển giao.");
    } finally {
      setTransferAction(null);
    }
  };

  const cancelConversationTransfer = async () => {
    if (!selected || transferAction) return;
    setTransferAction("cancel");
    setError("");
    try {
      await browserApi(`/chat/admin/conversations/${selected.id}/transfer`, { method: "DELETE" });
      await loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không hủy được yêu cầu chuyển giao.");
    } finally {
      setTransferAction(null);
    }
  };


  useEffect(() => {
    const timer = setTimeout(() => void loadConversations(), 250);
    return () => clearTimeout(timer);
  }, [loadConversations]);
  useEffect(() => {
    if (!selectedId) return;
    const timer = setTimeout(() => void loadMessages(selectedId), 0);
    return () => clearTimeout(timer);
  }, [selectedId, loadMessages]);
  useEffect(() => {
    const customerId = selected?.channel === "FACEBOOK" ? null : selected?.customer.id;
    if (!customerInfoOpen || !customerId) return;
    let active = true;
    void getAdminCustomer(customerId)
      .then((customer) => {
        if (active) setCustomerOrders({ customerId, status: "ready", ...customer.orderSummary });
      })
      .catch(() => {
        if (active) setCustomerOrders({ customerId, status: "error" });
      });
    return () => { active = false; };
  }, [customerInfoOpen, selected?.channel, selected?.customer.id]);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    let alive = true;
    void ensureAuthenticated().then((auth) => {
      if (!alive || auth.status !== "authenticated" || !auth.accessToken)
        return;
      const socketUrl =
        process.env.NEXT_PUBLIC_CHAT_SOCKET_URL || window.location.origin;
      const socket = io(`${socketUrl}/chat`, {
        path: "/socket.io",
        auth: { token: auth.accessToken },
        transports: ["websocket", "polling"],
      });
      socketRef.current = socket;
      socket.on("connect", () => setConnected(true));
      socket.on("disconnect", () => setConnected(false));
      socket.on("chat:message", (message: ChatMessage) => {
        void loadConversations();
        if (message.conversationId === selectedIdRef.current)
          setMessages((previous) =>
            previous.some((item) => item.id === message.id)
              ? previous
              : [...previous, message],
          );
      });
      socket.on("chat:conversation", () => void loadConversations());
    });
    return () => {
      alive = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [token, loadConversations]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!selectedId || (!content && !imageFiles.length) || sending) return;
    if (selected?.channel !== "FACEBOOK" && !canSendToSelected) {
      setError("Chỉ nhân viên đang phụ trách mới được gửi tin. Hãy nhận hoặc xác nhận bàn giao trước.");
      return;
    }
    if (imageFiles.length) {
      if (selected?.channel === "FACEBOOK") {
        setError("Hội thoại Facebook hiện chỉ hỗ trợ tin nhắn văn bản.");
        return;
      }
      setSending(true);
      setError("");
      const batchGroupId = imageFiles.find((item) => item.batchGroupId)?.batchGroupId ?? (imageFiles.length > 1 ? createUuid() : undefined);
      const sendingImages = imageFiles.map((item) => ({ ...item, ...(batchGroupId ? { batchGroupId } : {}) }));
      if (batchGroupId) setImageFiles(sendingImages);
      const sentPreviews: string[] = [];
      try {
        for (const [index, item] of sendingImages.entries()) {
          const form = new FormData();
          form.append("file", item.file);
          form.append("content", index === 0 ? content : "");
          if (item.batchGroupId) form.append("batchGroupId", item.batchGroupId);
          const message = await browserApi<ChatMessage>(`/chat/admin/conversations/${selectedId}/messages/image`, { method: "POST", body: form });
          sentPreviews.push(item.preview);
          setMessages((current) => current.some((existing) => existing.id === message.id) ? current : [...current, message]);
        }
        setDraft("");
        clearImage();
        void loadConversations();
      } catch (cause) {
        if (sentPreviews.length) setDraft("");
        const sentSet = new Set(sentPreviews);
        imageFilesRef.current.filter(({ preview }) => sentSet.has(preview)).forEach(({ preview }) => URL.revokeObjectURL(preview));
        setImageFiles((current) => current.filter(({ preview }) => !sentSet.has(preview)));
        setError(sentPreviews.length ? `Đã gửi ${sentPreviews.length}/${imageFiles.length} ảnh. ${cause instanceof Error ? cause.message : "Vui lòng thử lại ảnh còn lại."}` : cause instanceof Error ? cause.message : "Không gửi được ảnh. Vui lòng thử lại.");
      } finally {
        setSending(false);
      }
      return;
    }
    if (selected?.channel === "FACEBOOK") {
      try {
        const message = await browserApi<ChatMessage>(`/chat/admin/conversations/${selectedId}/messages`, {
          method: "POST",
          body: JSON.stringify({ content }),
        });
        setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
        setDraft("");
        void loadConversations();
      } catch {
        setError("Không gửi được tin nhắn Facebook. Kiểm tra quyền Page hoặc cửa sổ phản hồi của Messenger.");
      }
      return;
    }
    if (!socketRef.current?.connected) return;
    socketRef.current.emit("chat:send", {
      content,
      conversationId: selectedId,
    });
    setDraft("");
  };

  const markProductSent = (conversationId: string, productId: string) => {
    const key = `${conversationId}:${productId}`;
    setSentProducts((current) => ({ ...current, [key]: true }));
    const previousTimer = sentProductTimersRef.current.get(key);
    if (previousTimer) window.clearTimeout(previousTimer);
    const timer = window.setTimeout(() => {
      setSentProducts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      sentProductTimersRef.current.delete(key);
    }, 120_000);
    sentProductTimersRef.current.set(key, timer);
  };

  const postProduct = (conversationId: string, productId: string, variantId?: string, batchGroupId?: string) =>
    browserApi<ChatMessage>(`/chat/admin/conversations/${conversationId}/messages/product`, {
      method: "POST",
      body: JSON.stringify({ productId, ...(variantId ? { variantId } : {}), ...(batchGroupId ? { batchGroupId } : {}) }),
    });

  const toggleProductVariants = async (productId: string) => {
    if (variantPickerProductId === productId) {
      setVariantPickerProductId(null);
      return;
    }
    setVariantPickerProductId(productId);
    setProductDetailError("");
    if (productDetails[productId]) return;
    setProductDetailLoadingId(productId);
    try {
      const product = await getAdminProduct(productId);
      setProductDetails((current) => ({ ...current, [productId]: product }));
    } catch (cause) {
      setProductDetailError(cause instanceof Error ? cause.message : "Không tải được phiên bản sản phẩm.");
    } finally {
      setProductDetailLoadingId(null);
    }
  };

  const sendProduct = async (product: ProductSearchSuggestion) => {
    const conversationId = selectedId;
    if (!conversationId || selected?.channel === "FACEBOOK" || sendingProductId || sendingSelectedProducts) return;
    setSendingProductId(product.id);
    setError("");
    try {
      const message = await postProduct(conversationId, product.id, selectedVariantIds[product.id]);
      if (selectedIdRef.current === conversationId)
        setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
      markProductSent(conversationId, product.id);
      setSelectedProductIds((current) => current.filter((id) => id !== product.id));
      setSelectedVariantIds((current) => { const next = { ...current }; delete next[product.id]; return next; });
      void loadConversations();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không gửi được sản phẩm. Vui lòng thử lại.");
    } finally {
      setSendingProductId(null);
    }
  };

  const sendSelectedProducts = async () => {
    const conversationId = selectedId;
    if (!conversationId || selected?.channel === "FACEBOOK" || sendingSelectedProducts || sendingProductId) return;
    const products = productResults.filter((product) =>
      selectedProductIds.includes(product.id) && !sentProducts[`${conversationId}:${product.id}`],
    );
    if (products.length < 2) return;
    setSendingSelectedProducts(true);
    setError("");
    const sentMessages: ChatMessage[] = [];
    const failedProductIds: string[] = [];
    const batchGroupId = createUuid();
    for (const product of products) {
      try {
        sentMessages.push(await postProduct(conversationId, product.id, selectedVariantIds[product.id], batchGroupId));
        markProductSent(conversationId, product.id);
      } catch {
        failedProductIds.push(product.id);
      }
    }
    if (selectedIdRef.current === conversationId && sentMessages.length)
      setMessages((current) => [...current, ...sentMessages.filter((message) => !current.some((item) => item.id === message.id))]);
    setSelectedProductIds((current) => current.filter((id) => failedProductIds.includes(id)));
    if (failedProductIds.length)
      setError(`Đã gửi ${sentMessages.length}/${products.length} sản phẩm. Còn ${failedProductIds.length} sản phẩm chưa gửi được.`);
    setSelectedVariantIds((current) => Object.fromEntries(Object.entries(current).filter(([id]) => failedProductIds.includes(id))));
    void loadConversations();
    setSendingSelectedProducts(false);
  };

  const toggleStatus = async () => {
    if (!selected) return;
    await updateConversationStatus(selected);
  };

  const selectedProductsToSend = productResults.filter((product) =>
    selectedProductIds.includes(product.id) && !sentProducts[`${selectedId}:${product.id}`],
  );

  return (
    <div className="flex h-full w-full min-w-0 max-w-none min-h-0 flex-col">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-4 rounded-[2px] border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-[2px] bg-violet-50 text-violet-700"><MessageCircle size={20}/></span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Hội thoại</h1>
            <p className="mt-0.5 text-xs text-slate-500">Tin nhắn từ Website, Facebook và Telegram</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-9 items-center gap-2 rounded-[2px] border px-3 text-xs font-semibold ${connected ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}
          >
            <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-500" : "bg-amber-500"}`}/>
            {connected ? "Realtime đang hoạt động" : "Đang kết nối lại"}
          </span>
          <button
            onClick={() => void loadConversations()}
            aria-label="Làm mới danh sách"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[2px] border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="mb-3 shrink-0 rounded-[2px] bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      <div className={`relative grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-sm ${customerInfoOpen && selected ? "md:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_300px]" : "md:grid-cols-[300px_minmax(0,1fr)]"}`}>
        <aside
          className={`${selectedId ? "hidden md:flex" : "flex"} relative isolate min-h-0 flex-col border-r border-slate-200`}
        >
          <div className="space-y-3 border-b border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Hộp thư đến</h3>
              <span className="grid h-8 min-w-8 place-items-center rounded-[2px] bg-white px-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200">{items.length}</span>
            </div>
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Tìm hội thoại theo tên, email hoặc số điện thoại"
                placeholder="Tìm tên hoặc số điện thoại"
                className="h-10 w-full rounded-[2px] border border-slate-200 bg-white pl-9 pr-9 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"
              />
              {search && <button type="button" onClick={() => setSearch("")} aria-label="Xóa nội dung tìm kiếm" className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-[2px] text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"><X size={15} /></button>}
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-[2px] bg-slate-100 p-1" role="group" aria-label="Lọc trạng thái hội thoại">
              {(["ALL", "OPEN", "CLOSED"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                  className={`h-8 cursor-pointer rounded-[2px] px-1 text-xs font-semibold transition-colors ${statusFilter === status ? "bg-white text-vnx-primary shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                >
                  {status === "ALL" ? "Tất cả" : status === "OPEN" ? "Đang mở" : "Đã đóng"}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-white">
            {loading && <AdminLoadingPanel rows={5} />}
            {!loading && !items.length && (
              <div className="px-5 py-10 text-center">
                <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-400"><MessageCircle size={19} /></span>
                <p className="mt-3 text-sm font-medium text-slate-700">Chưa có hội thoại</p>
                <p className="mt-1 text-xs text-slate-500">Tin nhắn mới sẽ xuất hiện tại đây.</p>
              </div>
            )}
            {displayedItems.map((item) => (
              <div ref={openConversationMenuId === item.id ? openConversationMenuRef : null} key={item.id} className={`group relative flex h-[74px] items-center border-b border-slate-100 ${selectedId === item.id ? "bg-blue-50/80" : item.status === "CLOSED" ? "bg-slate-50/70 hover:bg-slate-100" : "bg-white hover:bg-slate-50"}`}>
                <button
                  onClick={() => { selectConversation(item.id); closeConversationMenu(); }}
                  className={`flex h-full min-w-0 flex-1 cursor-pointer items-center border-l-2 bg-transparent px-3 text-left transition-colors ${selectedId === item.id ? "border-l-vnx-primary" : "border-l-transparent"}`}
                >
                  <span className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-bold ${item.channel === "FACEBOOK" ? "bg-blue-100 text-blue-800" : "bg-violet-100 text-violet-800"}`}>
                    {initials(item.guestName || item.customer.fullName)}
                  </span>
                  <span className="ml-3 min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={`truncate text-sm ${item.unread ? "font-bold text-slate-900" : "font-semibold text-slate-800"}`}>{item.guestName || item.customer.fullName}</span>
                      {pinnedConversationIds.includes(item.id) && <Pin aria-label="Khách tiềm năng đã ghim" size={12} className="shrink-0 fill-blue-600 text-blue-600" />}
                    </span>
                    <span className="mt-1 flex min-w-0 items-center gap-1.5">
                      <span className={`shrink-0 rounded-[2px] px-1.5 py-0.5 text-[10px] font-bold leading-none ${item.status === "OPEN" ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{item.status === "OPEN" ? "Đang mở" : "Đã đóng"}</span>
                      {item.channel !== "FACEBOOK" && <span className={`shrink-0 rounded-[2px] px-1.5 py-0.5 text-[10px] font-bold leading-none ${item.controlMode === "AI_ACTIVE" ? "bg-violet-50 text-violet-700" : "bg-indigo-50 text-indigo-700"}`}>{item.controlMode === "AI_ACTIVE" ? "AI Active" : "Human + AI"}</span>}
                      {pinnedConversationIds.includes(item.id) && <span className="shrink-0 rounded-[2px] bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold leading-none text-blue-700">Tiềm năng</span>}
                      {item.unread && <span className="shrink-0 rounded-[2px] bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-blue-700">Chưa đọc</span>}
                    </span>
                    <span className="mt-1 flex min-w-0 items-center gap-1.5">
                      <span
                        title={item.channel === "FACEBOOK" ? "Hội thoại Facebook chưa có phân công admin riêng" : item.assignedAdmin ? `Phụ trách: ${item.assignedAdmin.fullName}${item.pendingAssignee ? ` · Đang chờ chuyển cho ${item.pendingAssignee.fullName}` : ""}` : "Chưa có admin nhận phụ trách"}
                        className={`max-w-[112px] shrink-0 truncate rounded-[2px] px-1.5 py-0.5 text-[10px] font-semibold leading-none ${item.channel === "FACEBOOK" ? "bg-slate-100 text-slate-600" : item.assignedAdmin ? "bg-[#edf7dc] text-vnx-primary" : "bg-slate-100 text-slate-500"}`}
                      >
                        {item.channel === "FACEBOOK" ? "Facebook · chung" : item.assignedAdmin ? compactAdminName(item.assignedAdmin.fullName) : "Chưa nhận"}
                      </span>
                      <span className={`min-w-0 flex-1 truncate text-xs ${item.unread ? "font-semibold text-slate-800" : "text-slate-500"}`}>{item.messages[0]?.content ?? "Chưa có tin nhắn"}</span>
                    </span>
                  </span>
                </button>
                <div className="flex h-full w-[82px] shrink-0 flex-col items-end justify-center gap-0.5 pr-2">
                  <time dateTime={item.lastMessageAt ?? undefined} className="whitespace-nowrap text-xs tabular-nums text-slate-400">{formatConversationTime(item.lastMessageAt)}</time>
                  <button
                    type="button"
                    aria-label={`Thao tác với hội thoại ${item.guestName || item.customer.fullName}`}
                    aria-expanded={openConversationMenuId === item.id}
                    aria-controls={`chat-conversation-menu-${item.id}`}
                    onClick={() => {
                      if (openConversationMenuId === item.id) closeConversationMenu();
                      else {
                        setClosingConversationMenuIds((current) => {
                          const next = new Set(current);
                          next.delete(item.id);
                          return next;
                        });
                        setOpenConversationMenuId(item.id);
                      }
                    }}
                    className={`grid h-7 w-7 cursor-pointer place-items-center rounded-[2px] bg-transparent transition-colors ${openConversationMenuId === item.id ? "text-vnx-primary" : "text-slate-400 hover:bg-black/5 hover:text-slate-700"}`}
                  >
                    <MoreVertical size={16} />
                  </button>
                </div>
                {(openConversationMenuId === item.id || closingConversationMenuIds.has(item.id)) && (
                  <div
                    id={`chat-conversation-menu-${item.id}`}
                    role="menu"
                    aria-label="Thao tác hội thoại"
                    aria-hidden={openConversationMenuId !== item.id}
                    inert={openConversationMenuId !== item.id}
                    data-open={openConversationMenuId === item.id}
                    onTransitionEnd={(event) => {
                      if (event.target === event.currentTarget && event.propertyName === "clip-path" && openConversationMenuId !== item.id) {
                        setClosingConversationMenuIds((current) => {
                          const next = new Set(current);
                          next.delete(item.id);
                          return next;
                        });
                      }
                    }}
                    className={`dropdown-curtain absolute right-2 top-[50px] z-10 w-52 origin-top-right overflow-hidden rounded-[4px] border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/5 ${openConversationMenuId === item.id ? "" : "pointer-events-none"}`}
                  >
                    <button type="button" role="menuitem" onClick={() => { togglePinnedConversation(item.id); closeConversationMenu(); }} className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[3px] px-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-[#edf7dc] hover:text-vnx-primary">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[3px] bg-blue-50 text-blue-700"><Pin size={14} /></span>{pinnedConversationIds.includes(item.id) ? "Bỏ ghim chat" : "Ghim chat"}
                    </button>
                    <button type="button" role="menuitem" onClick={() => { void updateConversationStatus(item); closeConversationMenu(); }} className={`flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[3px] px-2 text-left text-xs font-semibold transition-colors ${item.status === "OPEN" ? "text-rose-700 hover:bg-rose-50" : "text-emerald-700 hover:bg-emerald-50"}`}>
                      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-[3px] ${item.status === "OPEN" ? "bg-rose-50" : "bg-emerald-50"}`}>{item.status === "OPEN" ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}</span>{item.status === "OPEN" ? "Đóng chat" : "Mở chat"}
                    </button>
                    <button type="button" role="menuitem" onClick={() => { selectConversation(item.id); closeConversationMenu(); }} className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[3px] px-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-[#edf7dc] hover:text-vnx-primary">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[3px] bg-violet-50 text-violet-700"><Info size={14} /></span>Thông tin khách
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </aside>
        <section
          className={`${selectedId ? "flex" : "hidden md:flex"} min-h-0 min-w-0 flex-col`}
        >
          {!selected && (
            <div className="m-auto max-w-sm px-6 text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-slate-100 text-slate-400"><MessageCircle className="h-6 w-6" /></span>
              <p className="mt-4 font-semibold text-slate-800">Chọn một hội thoại</p>
              <p className="mt-1 text-sm text-slate-500">Nội dung trao đổi sẽ hiển thị tại đây.</p>
            </div>
          )}
          {selected && (
            <>
              <header className="flex min-h-[68px] shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    onClick={() => selectConversation(null)}
                    aria-label="Quay lại danh sách"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] text-slate-500 hover:bg-slate-100 md:hidden cursor-pointer"
                  >
                    <ArrowLeft size={18} />
                  </button>
                  <span className={`hidden h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-bold sm:grid ${selected.channel === "FACEBOOK" ? "bg-blue-100 text-blue-800" : "bg-violet-100 text-violet-800"}`}>{initials(selected.guestName || selected.customer.fullName)}</span>
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold text-slate-900">
                      {selected.guestName || selected.customer.fullName}
                    </h2>
                    <div className="mt-1 flex items-center gap-1.5 text-xs">
                      <span className={`rounded-[2px] px-1.5 py-0.5 font-semibold ${selected.channel === "FACEBOOK" ? "bg-blue-50 text-blue-700" : "bg-violet-50 text-violet-700"}`}>{selected.channel === "FACEBOOK" ? "Facebook" : "Website"}</span>
                      <span className={`rounded-[2px] px-1.5 py-0.5 font-semibold ${selected.status === "OPEN" ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{selected.status === "OPEN" ? "Đang mở" : "Đã đóng"}</span>
                      {selected.channel !== "FACEBOOK" && <span className={`rounded-[2px] px-1.5 py-0.5 font-semibold ${selected.controlMode === "AI_ACTIVE" ? "bg-violet-50 text-violet-700" : selected.assignmentStatus === "WAITING" ? "bg-amber-50 text-amber-800" : "bg-indigo-50 text-indigo-700"}`}>{selected.controlMode === "AI_ACTIVE" ? "AI Active" : selected.assignmentStatus === "WAITING" ? "Đang chờ nhân viên" : "Human Active + AI gợi ý"}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => togglePinnedConversation(selected.id)}
                    aria-label={pinnedConversationIds.includes(selected.id) ? "Bỏ ghim khách tiềm năng" : "Ghim khách tiềm năng"}
                    aria-pressed={pinnedConversationIds.includes(selected.id)}
                    title={pinnedConversationIds.includes(selected.id) ? "Bỏ ghim khách tiềm năng" : "Ghim khách tiềm năng"}
                    className={`grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] border transition-colors ${pinnedConversationIds.includes(selected.id) ? "border-blue-300 bg-blue-100 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary"}`}
                  >
                    <Pin size={16} className={pinnedConversationIds.includes(selected.id) ? "fill-current" : ""} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerInfoOpen((open) => !open)}
                    aria-label={`Thông tin khách hàng: ${selected.guestName || selected.customer.fullName}`}
                    aria-expanded={customerInfoOpen}
                    title="Xem thông tin khách hàng"
                    className={`grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] border transition-colors ${customerInfoOpen ? "border-blue-300 bg-blue-100 text-vnx-primary" : "border-slate-200 bg-white text-slate-600 hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary"}`}
                  >
                    <Info size={17} />
                  </button>
                  {selected.channel !== "FACEBOOK" && (() => {
                    const ownedByAnother = selected.assignmentStatus === "ASSIGNED" && selected.assignedAdminId !== currentAdminId;
                    const nextMode = selected.controlMode === "AI_ACTIVE" || selected.assignmentStatus !== "ASSIGNED" ? "AI_ASSIST" : "AI_ACTIVE";
                    return <button
                      type="button"
                      onClick={() => void updateConversationControl("control-mode", { mode: nextMode })}
                      disabled={selected.status !== "OPEN" || ownedByAnother}
                      aria-label={selected.controlMode === "AI_ACTIVE" || selected.assignmentStatus !== "ASSIGNED" ? "Nhận phụ trách và bật AI gợi ý" : "Chuyển sang AI Active"}
                      aria-pressed={selected.controlMode === "AI_ASSIST" && selected.assignmentStatus === "ASSIGNED"}
                      title={ownedByAnother ? `Hội thoại do ${selected.assignedAdmin?.fullName ?? "admin khác"} phụ trách; bạn chỉ có thể xem.` : selected.controlMode === "AI_ACTIVE" || selected.assignmentStatus !== "ASSIGNED" ? "Nhận phụ trách + bật AI gợi ý" : "Bật AI Active"}
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-[2px] border transition-colors ${selected.controlMode === "AI_ACTIVE" ? "cursor-pointer border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100" : "cursor-pointer border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"} disabled:cursor-not-allowed disabled:opacity-40`}
                    ><Sparkles size={16} /></button>;
                  })()}
                  {selected.channel !== "FACEBOOK" && selected.assignmentStatus === "ASSIGNED" && selected.assignedAdminId === currentAdminId && (
                    <button
                      type="button"
                      onClick={() => void openTransferDialog()}
                      disabled={selected.status !== "OPEN" || Boolean(selected.pendingAssigneeId) || Boolean(transferAction)}
                      aria-label="Chuyển giao hội thoại"
                      title={selected.pendingAssignee ? `Đang chờ ${selected.pendingAssignee.fullName} nhận hội thoại` : "Chuyển giao hội thoại cho admin khác"}
                      className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[2px] border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 transition-colors hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <ArrowRightLeft size={15} />
                    </button>
                  )}
                  <button
                    onClick={() => void toggleStatus()}
                    aria-label={selected.status === "OPEN" ? "Đóng hội thoại" : "Mở lại hội thoại"}
                    title={selected.status === "OPEN" ? "Đóng hội thoại" : "Mở lại hội thoại"}
                    className={`grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-[2px] border transition-colors ${selected.status === "OPEN" ? "border-slate-200 text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
                  >
                    {selected.status === "OPEN" ? <LockKeyhole size={15} /> : <LockKeyholeOpen size={15} />}
                  </button>
                </div>
              </header>
              {selected.channel !== "FACEBOOK" && selected.pendingAssigneeId && selected.assignedAdminId === currentAdminId && (
                <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700">
                  <span>Đang chờ {selected.pendingAssignee?.fullName ?? "admin được chọn"} xác nhận nhận hội thoại.</span>
                  <button type="button" onClick={() => void cancelConversationTransfer()} disabled={Boolean(transferAction)} className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60">
                    {transferAction === "cancel" ? "Đang hủy…" : "Hủy yêu cầu"}
                  </button>
                </div>
              )}
              {selected.channel !== "FACEBOOK" && selected.pendingAssigneeId === currentAdminId && selected.assignedAdminId !== currentAdminId && (
                <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700">
                  <span>{selected.assignedAdmin?.fullName ?? "Một admin"} muốn chuyển hội thoại này cho bạn.</span>
                  <button type="button" onClick={() => void acceptConversationTransfer()} disabled={Boolean(transferAction)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
                    <Check size={14} />
                    {transferAction === "accept" ? "Đang nhận…" : "Nhận hội thoại"}
                  </button>
                </div>
              )}
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/80 p-4 sm:p-5">
                {messagesLoadedFor !== selectedId && <div aria-busy="true" className="space-y-3 py-4"><div className="motion-safe:animate-pulse h-12 w-2/3 rounded-[8px] bg-slate-200" /><div className="motion-safe:animate-pulse ml-auto h-12 w-1/2 rounded-[8px] bg-blue-100" /><div className="motion-safe:animate-pulse h-16 w-3/5 rounded-[8px] bg-slate-200" /></div>}
                {messagesLoadedFor === selectedId && !messages.length && <div className="grid min-h-48 place-items-center text-center"><div><MessageCircle className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-3 text-sm font-medium text-slate-700">Chưa có tin nhắn</p><p className="mt-1 text-xs text-slate-500">Gửi lời chào để bắt đầu trao đổi.</p></div></div>}
                {hasOlder && (
                  <button
                    onClick={() => void loadOlderMessages(selected.id)}
                    disabled={loadingOlder}
                    className="w-full py-1 text-xs font-medium text-vnx-primary hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {loadingOlder ? "Đang tải…" : "Tải tin nhắn cũ hơn"}
                  </button>
                )}
                {groupChatMessages(messagesLoadedFor === selectedId ? messages : []).map((group) => {
                  const message = group[0];
                  const grouped = group.length > 1;
                  const incoming = message.source === "WEB_CUSTOMER" || message.source === "FACEBOOK_CUSTOMER";
                  return <div key={message.batchGroupId ?? message.id} className={`flex ${incoming ? "justify-start" : "justify-end"}`}>
                      <div className={`max-w-[min(82%,680px)] rounded-[10px] px-3.5 py-2.5 text-sm shadow-sm ${message.visibility === "INTERNAL" ? "border border-amber-200 bg-amber-50 text-amber-950" : incoming ? "border border-slate-200 bg-white text-slate-800" : "bg-vnx-primary text-white"}`}>
                      <p className="mb-1 text-xs font-semibold opacity-75">{message.senderName}{message.visibility === "INTERNAL" ? " · Nội bộ" : ""}</p>
                      <div className={grouped ? "grid grid-cols-2 gap-2" : "space-y-1"}>
                        {group.map((item) => <div key={item.id} className={grouped ? "min-w-0 rounded-md bg-white/10 p-1" : ""}>
                          {item.content.trim() !== "Đã gửi một hình ảnh." && !item.productContext && <p className="whitespace-pre-wrap break-words">{item.content}</p>}
                          {item.productContext && <div className="mt-2 w-full max-w-[300px] rounded-lg border border-blue-200 bg-white p-2.5 text-slate-800">
                            {!grouped && <p className="mb-2 text-xs font-bold uppercase tracking-wide text-vnx-primary">{item.source === "WEB_ADMIN" ? "Sản phẩm gửi cho khách" : "Sản phẩm khách cần tư vấn"}</p>}
                            <div className="flex items-center gap-2.5">
                              {item.productContext.imageStorageKey && <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-slate-50"><Image src={getMediaUrl(item.productContext.imageStorageKey)} alt="" fill sizes="40px" className="object-contain" /></div>}
                              <div className="min-w-0"><p className="line-clamp-2 text-xs font-semibold">{item.productContext.name}</p><p className="mt-0.5 truncate text-xs text-slate-500">{item.productContext.variantLabel ?? "Chưa chọn phiên bản"}</p>{item.productContext.variantPrice != null && <p className="mt-1 text-xs font-semibold text-rose-600">{new Intl.NumberFormat("vi-VN").format(Number(item.productContext.variantPrice))} ₫</p>}{item.productContext.variantComparePrice != null && <del className="block text-xs text-slate-400">{new Intl.NumberFormat("vi-VN").format(Number(item.productContext.variantComparePrice))} ₫</del>}{item.productContext.inventoryMode === "TRACKED" && item.productContext.availableQuantity != null && <p className="mt-0.5 text-xs text-emerald-700">Còn hàng ({item.productContext.availableQuantity})</p>}{item.productContext.inventoryMode === "ORDER_ON_REQUEST" && <p className="mt-0.5 text-xs text-amber-700">Đặt theo yêu cầu</p>}</div>
                            </div>
                            <button type="button" onClick={() => setProductPreview({ productId: item.productContext!.productId, variantId: item.productContext!.variantId })} className="mt-2 inline-flex min-h-7 cursor-pointer items-center rounded-[2px] bg-vnx-primary px-2 text-xs font-semibold text-white hover:bg-vnx-primary-hover">Kiểm tra sản phẩm</button>
                          </div>}
                          {item.imageStorageKey && <ChatMessageImage messageId={item.id} alt="Ảnh đính kèm trong hội thoại" />}
                          {item.source === "AI_SUGGESTION" && <button type="button" onClick={() => setDraft(item.content)} disabled={!canSendToSelected} className="mt-2 rounded-[2px] border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 disabled:opacity-50">Dùng gợi ý để soạn trả lời</button>}
                        </div>)}
                      </div>
                      <time className="mt-1 block text-right text-xs opacity-70">{new Date(group[group.length - 1].createdAt).toLocaleString("vi-VN")}</time>
                    </div>
                  </div>;
                })}
                <div ref={endRef} />
              </div>
              <form onSubmit={(event) => void send(event)} onPaste={(event) => { const file = Array.from(event.clipboardData.items).find((item) => item.type.startsWith("image/"))?.getAsFile(); if (!file) return; event.preventDefault(); if (!canSendToSelected) return; if (selected?.channel === "FACEBOOK") { setError("Hội thoại Facebook hiện chỉ hỗ trợ tin nhắn văn bản."); return; } chooseImages([file]); }} className="relative shrink-0 border-t border-slate-200 bg-white p-4">
                {!!imageFiles.length && <div className="mb-3 flex gap-2 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-2">{imageFiles.map((item, index) => <div key={item.preview} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-white"><Image src={item.preview} alt={`Ảnh ${index + 1} sắp gửi`} fill sizes="56px" className="object-contain" unoptimized /><button type="button" aria-label={`Bỏ ảnh ${index + 1}`} onClick={() => removeImage(index)} className="absolute right-0.5 top-0.5 grid h-5 w-5 cursor-pointer place-items-center rounded-full bg-white/90 text-slate-600"><X size={12} /></button></div>)}</div>}
                <div className="flex items-center gap-2">
                <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={!canSendToSelected} className="sr-only" onChange={(event) => { chooseImages(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
                {selected?.channel !== "FACEBOOK" && <div ref={productPickerRef} className="relative shrink-0">
                  <button type="button" onClick={() => setProductPickerOpen((open) => !open)} aria-label="Gửi sản phẩm cho khách" aria-expanded={productPickerOpen} disabled={!canSendToSelected} title="Tìm và gửi sản phẩm" className={`grid h-10 w-10 cursor-pointer place-items-center rounded-[2px] border ${productPickerOpen ? "border-blue-300 bg-blue-50 text-vnx-primary" : "border-slate-300 text-slate-600 hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary"}`}>
                    <PackageSearch size={17} />
                  </button>
                  {productPickerOpen && <div className="absolute bottom-[calc(100%+10px)] left-0 z-30 w-[min(360px,calc(100vw-32px))] overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl">
                    <div className="border-b border-slate-100 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2"><p className="text-xs font-semibold text-slate-800">Gửi sản phẩm cho khách</p><button type="button" onClick={() => setProductPickerOpen(false)} aria-label="Đóng danh sách sản phẩm" title="Đóng" className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X size={15} /></button></div>
                      <div className="relative">
                        <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input autoFocus value={productSearch} onChange={(event) => { setProductSearch(event.target.value); setSelectedProductIds([]); setSelectedVariantIds({}); }} placeholder="Tìm theo tên hoặc mã sản phẩm" aria-label="Tìm sản phẩm để gửi trong chat" className="h-9 w-full rounded-[2px] border border-slate-300 pl-8 pr-3 text-xs outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" />
                      </div>
                    </div>
                    <div className="max-h-72 overflow-y-auto p-1.5">
                      {productSearch.trim().length < 2 ? <p className="px-3 py-5 text-center text-xs text-slate-500">Nhập ít nhất 2 ký tự để tìm sản phẩm.</p>
                        : productSearchLoading ? <p className="px-3 py-5 text-center text-xs text-slate-500">Đang tìm sản phẩm…</p>
                          : productSearchError ? <p role="alert" className="px-3 py-5 text-center text-xs text-rose-600">{productSearchError}</p>
                            : productResults.length ? productResults.map((product) => {
                              const activeVariants = productDetails[product.id]?.variants?.filter((variant) => variant.status === "ACTIVE") ?? [];
                              const selectedVariant = activeVariants.find((variant) => variant.id === selectedVariantIds[product.id]);
                              const displayedVariant = selectedVariant ?? (activeVariants.length === 1 ? activeVariants[0] : undefined);
                              const fixedPrices = activeVariants.filter((variant) => variant.pricingMode === "FIXED" && variant.price != null).map((variant) => Number(variant.price));
                              const priceLabel = displayedVariant
                                ? displayedVariant.pricingMode === "FIXED" && displayedVariant.price != null ? formatVnd(displayedVariant.price) : "Liên hệ"
                                : activeVariants.length > 1
                                  ? `${activeVariants.length} phiên bản${fixedPrices.length ? ` · ${formatVnd(Math.min(...fixedPrices))}${Math.max(...fixedPrices) !== Math.min(...fixedPrices) ? ` – ${formatVnd(Math.max(...fixedPrices))}` : ""}` : ""}`
                                  : product.pricingMode === "FIXED" && product.price !== null ? `Giá mặc định ${formatVnd(product.price)}` : "Liên hệ";
                              const selectedVariantStock = displayedVariant?.inventoryMode === "TRACKED"
                                ? displayedVariant.inventories?.reduce((total, inventory) => total + Math.max(0, inventory.quantity - inventory.reservedQuantity), 0) ?? 0
                                : null;
                              const sentKey = `${selectedId}:${product.id}`;
                              const alreadySent = sentProducts[sentKey] === true;
                              return <div key={product.id} className="rounded-[3px] hover:bg-slate-50">
                                <div className="flex items-center gap-2 p-2">
                                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                                    <input type="checkbox" checked={selectedProductIds.includes(product.id)} disabled={!canSendToSelected || alreadySent || sendingProductId !== null || sendingSelectedProducts} onChange={(event) => setSelectedProductIds((current) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))} aria-label={`Chọn ${product.name}`} className="h-4 w-4 shrink-0 cursor-pointer accent-vnx-primary disabled:cursor-not-allowed" />
                                    <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[3px] bg-slate-50">{product.imageStorageKey && <Image src={getMediaUrl(product.imageStorageKey)} alt={product.imageAlt ?? ""} fill sizes="44px" className="object-contain" />}</div>
                                    <div className="min-w-0 flex-1"><p className="line-clamp-2 text-xs font-medium leading-4 text-slate-800">{product.name}</p><p className="mt-1 truncate text-xs text-slate-500">{displayedVariant ? `${adminVariantLabel(displayedVariant)} · ` : product.brandName ? `${product.brandName} · ` : ""}{priceLabel}{selectedVariantStock != null ? ` · Còn ${selectedVariantStock}` : displayedVariant?.inventoryMode === "ORDER_ON_REQUEST" ? " · Đặt theo yêu cầu" : ""}</p></div>
                                  </label>
                                  <button type="button" onClick={() => void toggleProductVariants(product.id)} aria-expanded={variantPickerProductId === product.id} className="h-8 shrink-0 cursor-pointer rounded-[2px] border border-slate-300 px-2 text-xs font-medium text-slate-600 hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary">Phiên bản</button>
                                  <button type="button" onClick={() => void sendProduct(product)} disabled={!canSendToSelected || sendingProductId !== null || sendingSelectedProducts || alreadySent} className={`h-8 shrink-0 rounded-[2px] px-2.5 text-xs font-semibold disabled:cursor-not-allowed ${alreadySent ? "border border-emerald-200 bg-emerald-50 text-emerald-700" : "cursor-pointer bg-vnx-primary text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60"}`}>{sendingProductId === product.id ? "Đang gửi" : alreadySent ? "Đã gửi" : "Gửi"}</button>
                                </div>
                                {variantPickerProductId === product.id && <div className="border-t border-slate-100 px-3 pb-2.5 pt-2">
                                  {productDetailLoadingId === product.id ? <p className="text-xs text-slate-500">Đang tải phiên bản…</p>
                                    : productDetailError ? <p role="alert" className="text-xs text-rose-600">{productDetailError}</p>
                                      : activeVariants.length > 1 ? <><label htmlFor={`chat-product-variant-${product.id}`} className="mb-1 block text-xs font-medium text-slate-600">Phiên bản gửi cho khách</label><select id={`chat-product-variant-${product.id}`} value={selectedVariantIds[product.id] ?? ""} onChange={(event) => setSelectedVariantIds((current) => ({ ...current, [product.id]: event.target.value }))} className="h-8 w-full rounded-[2px] border border-slate-300 bg-white px-2 text-xs outline-none focus:border-vnx-primary"><option value="">Gửi sản phẩm chung · khách tự chọn</option>{activeVariants.map((variant) => {
                                        const stock = variant.inventoryMode === "TRACKED" ? variant.inventories?.reduce((total, inventory) => total + Math.max(0, inventory.quantity - inventory.reservedQuantity), 0) ?? 0 : null;
                                        const detail = variant.pricingMode === "FIXED" && variant.price != null ? formatVnd(variant.price) : "Liên hệ";
                                        return <option key={variant.id} value={variant.id}>{adminVariantLabel(variant)} · {detail} · {stock == null ? "Đặt theo yêu cầu" : `Còn ${stock}`}</option>;
                                      })}</select></>
                                        : activeVariants.length === 1 ? <p className="text-xs text-slate-500">Sản phẩm có một phiên bản; thẻ gửi sẽ kèm phiên bản này.</p>
                                          : <p className="text-xs text-slate-500">Sản phẩm chưa có phiên bản đang hoạt động.</p>}
                                </div>}
                              </div>;
                            })
                              : <p className="px-3 py-5 text-center text-xs text-slate-500">Không tìm thấy sản phẩm đã xuất bản.</p>}
                    </div>
                    {selectedProductsToSend.length >= 2 && <div className="border-t border-slate-100 p-2"><button type="button" onClick={() => void sendSelectedProducts()} disabled={!canSendToSelected || sendingSelectedProducts || sendingProductId !== null} className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-vnx-primary text-xs font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60"><Send size={14} />{sendingSelectedProducts ? `Đang gửi ${selectedProductsToSend.length} sản phẩm…` : `Gửi tất cả (${selectedProductsToSend.length})`}</button></div>}
                  </div>}
                </div>}
                {selected?.channel !== "FACEBOOK" && <button type="button" onClick={() => imageInputRef.current?.click()} disabled={!canSendToSelected} aria-label="Đính kèm ảnh" title="Đính kèm ảnh hoặc dán ảnh chụp màn hình" className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-[2px] border border-slate-300 text-slate-600 hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary"><ImagePlus size={17} /></button>}
                <input
                  value={draft}
                  readOnly={!canSendToSelected}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={3500}
                  placeholder={canSendToSelected ? "Trả lời khách hàng…" : selected?.assignedAdmin?.fullName ? `Chỉ xem — ${selected.assignedAdmin.fullName} đang phụ trách` : "Chọn chế độ Human Active + AI gợi ý để nhận phụ trách"}
                  className="h-10 min-w-0 flex-1 rounded-[2px] border border-slate-300 px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"
                />
                <button
                  type="submit"
                  disabled={(!draft.trim() && !imageFiles.length) || sending || !canSendToSelected || (selected.channel !== "FACEBOOK" && !connected && !imageFiles.length)}
                  className="flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send size={16} />
                  {sending ? "Đang gửi" : "Gửi"}
                </button>
                </div>
                <p className="mt-1 text-xs text-slate-400">{selected?.channel === "FACEBOOK" ? "Hội thoại Facebook hiện chỉ hỗ trợ tin nhắn văn bản." : "Có thể chọn ảnh hoặc dán ảnh chụp màn hình · tối đa 5 MB"}</p>
              </form>
            </>
          )}
        </section>
        {customerInfoOpen && selected && (
          <aside className="absolute inset-y-0 right-0 z-20 flex w-[min(320px,88vw)] min-h-0 min-w-0 flex-col border-l border-slate-200 bg-white shadow-xl xl:static xl:z-auto xl:w-auto xl:shadow-none">
            <div className="flex min-h-[68px] shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
              <div className="min-w-0">
                <h3 className="font-semibold text-slate-900">Thông tin khách hàng</h3>
                <p className="mt-0.5 text-xs text-slate-500">Thông tin hiện có trong hội thoại</p>
              </div>
              <button type="button" onClick={() => setCustomerInfoOpen(false)} aria-label="Thu gọn thông tin khách hàng" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100">
                <X size={17} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mb-4 flex items-center gap-3 rounded-[2px] border border-slate-200 bg-slate-50 p-3">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-bold ${selected.channel === "FACEBOOK" ? "bg-blue-100 text-blue-800" : "bg-violet-100 text-violet-800"}`}>{initials(selected.guestName || selected.customer.fullName)}</span>
                <div className="min-w-0">
                  <p className="break-words font-semibold text-slate-900">{selected.guestName || selected.customer.fullName || "Khách vãng lai"}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{selected.customer.id && selected.channel !== "FACEBOOK" ? "Khách có tài khoản" : selected.channel === "FACEBOOK" ? "Khách từ Facebook" : "Khách vãng lai"}</p>
                </div>
              </div>
              <dl className="divide-y divide-slate-100 rounded-[2px] border border-slate-200 px-3">
                {selected.channel !== "FACEBOOK" && <>
                  <div className="py-3"><dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Số điện thoại</dt><dd className="mt-1 break-words text-sm font-medium text-slate-800">{selected.guestPhone || selected.customer.phone || "Chưa cung cấp"}</dd></div>
                  <div className="py-3"><dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Email</dt><dd className="mt-1 break-words text-sm font-medium text-slate-800">{selected.customer.id ? selected.customer.email || "Chưa cung cấp" : "Chưa cung cấp"}</dd></div>
                </>}
                <div className="py-3"><dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Kênh liên hệ</dt><dd className="mt-1 text-sm font-medium text-slate-800">{selected.channel === "FACEBOOK" ? "Facebook Messenger" : "Website"}</dd></div>
                <div className="py-3"><dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Trạng thái hội thoại</dt><dd className="mt-1 text-sm font-medium text-slate-800">{selected.status === "OPEN" ? "Đang mở" : "Đã đóng"}</dd></div>
              </dl>
              {selected.customer.id && selected.channel !== "FACEBOOK" && (
                <section className="mt-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Lịch sử mua hàng</h4>
                  {!selectedCustomerOrders ? (
                    <div aria-label="Đang tải tổng quan đơn hàng" className="grid grid-cols-2 gap-2">
                      <div className="h-[68px] animate-pulse rounded-[2px] bg-slate-100" />
                      <div className="h-[68px] animate-pulse rounded-[2px] bg-slate-100" />
                    </div>
                  ) : selectedCustomerOrders.status === "error" ? (
                    <p className="rounded-[2px] bg-rose-50 px-3 py-2.5 text-xs text-rose-700">Không tải được tổng quan đơn hàng.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-[2px] border border-slate-200 bg-slate-50 p-3"><p className="text-xs text-slate-500">Tổng đơn hàng</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{selectedCustomerOrders.count}</p></div>
                      <div className="rounded-[2px] border border-blue-100 bg-blue-50/60 p-3"><p className="text-xs text-slate-500">Tổng giá trị đơn</p><p className="mt-1 break-words text-sm font-bold tabular-nums text-vnx-primary">{new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(selectedCustomerOrders.totalSpent)}</p></div>
                    </div>
                  )}
                </section>
              )}
              {selected.channel === "FACEBOOK" && <p className="mt-3 rounded-[2px] bg-blue-50 px-3 py-2.5 text-xs leading-5 text-blue-800">Meta không cung cấp email hoặc số điện thoại trong dữ liệu hội thoại hiện có.</p>}
            </div>
          </aside>
        )}
      </div>
      {productPreview && <ProductAdviceModal productId={productPreview.productId} requestedVariantId={productPreview.variantId} onClose={() => setProductPreview(null)} />}
      {transferDialogOpen && selected && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !transferAction) setTransferDialogOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="transfer-dialog-title" className="w-full max-w-md rounded-[4px] border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="transfer-dialog-title" className="text-base font-bold text-slate-900">Chuyển giao hội thoại</h2>
                <p className="mt-1 text-sm text-slate-500">Chọn admin nhận tiếp hội thoại với {selected.guestName || selected.customer.fullName}.</p>
              </div>
              <button type="button" aria-label="Đóng" onClick={() => setTransferDialogOpen(false)} disabled={Boolean(transferAction)} className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed"><X size={17} /></button>
            </div>
            <form onSubmit={(event) => void requestConversationTransfer(event)} className="mt-5 space-y-4">
              <label className="block text-sm font-semibold text-slate-700" htmlFor="transfer-target-admin">Admin nhận hội thoại</label>
              {transferAdminsLoading ? (
                <div aria-label="Đang tải danh sách admin" className="h-10 animate-pulse rounded-[2px] bg-slate-100" />
              ) : transferAdmins.length ? (
                <select id="transfer-target-admin" required value={transferTargetId} onChange={(event) => setTransferTargetId(event.target.value)} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]">
                  <option value="" disabled>Chọn admin</option>
                  {transferAdmins.map((admin) => <option key={admin.id} value={admin.id}>{admin.fullName} · {admin.email}</option>)}
                </select>
              ) : (
                <p className="rounded-[2px] border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">Không có admin khác đang hoạt động để nhận chuyển giao.</p>
              )}
              <p className="text-xs leading-5 text-slate-500">Admin được chọn cần xác nhận nhận hội thoại. Trong lúc chờ, bạn vẫn là người phụ trách.</p>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => setTransferDialogOpen(false)} disabled={Boolean(transferAction)} className="h-9 cursor-pointer rounded-[2px] border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed">Hủy</button>
                <button type="submit" disabled={transferAdminsLoading || !transferTargetId || Boolean(transferAction)} className="h-9 cursor-pointer rounded-[2px] bg-vnx-primary px-3.5 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
                  {transferAction === "request" ? "Đang gửi…" : "Gửi yêu cầu"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
