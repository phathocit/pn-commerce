"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { MoreVertical, Pencil, Star, Trash2, X } from "lucide-react";
import { browserApi } from "@/lib/http/browser-api";
import { useAuthStore } from "@/features/auth/stores/auth.store";

type ReviewImage = { key: string; url: string };
type SavedReview = { id: string; rating: number; content: string | null; images: ReviewImage[]; createdAt: string; updatedAt?: string };
type Review = { id: string; rating: number; content: string | null; images: ReviewImage[]; createdAt: string; displayName: string };
type ReviewList = { averageRating: number; total: number; reviews: Review[] };
type MyReview = { eligible: boolean; review: SavedReview | null };
type GuestReview = { productName: string; review: SavedReview | null };

export function ProductReviews({ slug }: { slug: string }) {
  const authStatus = useAuthStore((state) => state.status);
  const userId = useAuthStore((state) => state.user?.id);
  const userRole = useAuthStore((state) => state.user?.role);
  const [data, setData] = useState<ReviewList | null>(null);
  const [mineResult, setMineResult] = useState<{ userId: string; slug: string; data: MyReview } | null>(null);
  const [guestToken, setGuestToken] = useState("");
  const guestTokenRef = useRef("");
  const [guestReview, setGuestReview] = useState<GuestReview | null>(null);
  const mine = mineResult && mineResult.userId === userId && mineResult.slug === slug ? mineResult.data : null;
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState("");
  const [existingImages, setExistingImages] = useState<ReviewImage[]>([]);
  const [newImages, setNewImages] = useState<Array<{ file: File; url: string }>>([]);
  const newImageUrls = useRef<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const reviews = data?.reviews ?? [];
  const ownReview = guestReview?.review ?? mine?.review ?? null;
  const canReview = (authStatus === "authenticated" && mine?.eligible === true) || Boolean(guestReview);
  const showReviewForm = canReview && (!ownReview || editing);
  const featuredReviews = [...reviews].filter((review) => review.id !== ownReview?.id).sort((a, b) => b.rating - a.rating || Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 6);
  const displayedReviews = featuredReviews;
  const visibleReviewCount = displayedReviews.length + (ownReview ? 1 : 0);

  useEffect(() => {
    if (!menuOpen) return;
    const closeMenu = (event: PointerEvent) => {
      if (!actionMenuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  useEffect(() => () => newImageUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  useEffect(() => {
    if (!showAllReviews) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowAllReviews(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [showAllReviews]);

  useEffect(() => {
    let active = true;
    browserApi<ReviewList>(`/catalog/products/${encodeURIComponent(slug)}/reviews`, { skipAuth: true, cache: "no-store" })
      .then((result) => { if (active) setData(result); })
      .catch(() => { if (active) setError("Chưa tải được đánh giá. Vui lòng thử lại."); });
    return () => { active = false; };
  }, [slug, refreshKey]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const fragmentQueryIndex = url.hash.indexOf("?");
    const fragmentToken = fragmentQueryIndex >= 0
      ? new URLSearchParams(url.hash.slice(fragmentQueryIndex + 1)).get("reviewToken")
      : null;
    const token = url.searchParams.get("reviewToken") ?? fragmentToken;
    if (!token) return;
    guestTokenRef.current = token;
    url.searchParams.delete("reviewToken");
    if (fragmentToken && fragmentQueryIndex >= 0) url.hash = url.hash.slice(0, fragmentQueryIndex);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    browserApi<GuestReview>(`/catalog/products/${encodeURIComponent(slug)}/reviews/guest/verify`, { method: "POST", body: JSON.stringify({ token }), skipAuth: true, cache: "no-store" })
      .then((result) => { setGuestToken(token); setGuestReview(result); setRating(result.review?.rating ?? 5); setContent(result.review?.content ?? ""); setExistingImages(result.review?.images ?? []); })
      .catch((cause) => { setGuestToken(token); setError(cause instanceof Error ? cause.message : "Liên kết đánh giá không hợp lệ hoặc đã hết hạn."); });
  }, [slug]);

  useEffect(() => {
    if (guestToken || authStatus !== "authenticated" || userRole !== "CUSTOMER" || !userId) return;
    let active = true;
    browserApi<MyReview>(`/catalog/products/${encodeURIComponent(slug)}/reviews/mine`, { cache: "no-store" })
      .then((result) => {
        if (!active) return;
        setMineResult({ userId, slug, data: result });
        setError("");
        setRating(result.review?.rating ?? 5);
        setContent(result.review?.content ?? "");
        setExistingImages(result.review?.images ?? []);
      })
      .catch(() => { if (active) setError("Chưa kiểm tra được điều kiện đánh giá. Vui lòng thử lại."); });
    return () => { active = false; };
  }, [authStatus, userRole, slug, userId, guestToken, refreshKey]);

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const body = new FormData();
      body.set("rating", String(rating));
      body.set("content", content.trim());
      body.set("keepImages", JSON.stringify(existingImages.map(({ key }) => key)));
      if (guestTokenRef.current) body.set("token", guestTokenRef.current);
      newImages.forEach(({ file }) => body.append("images", file));
      const result = await browserApi<SavedReview>(`/catalog/products/${encodeURIComponent(slug)}/reviews${guestToken ? "/guest" : ""}`, { method: "POST", body, skipAuth: Boolean(guestToken) });
      if (guestToken) setGuestReview((current) => current ? { ...current, review: result } : current);
      else setMineResult((current) => current ? { ...current, data: { ...current.data, review: result } } : current);
      setNotice("Đã lưu đánh giá.");
      setEditing(false);
      newImageUrls.current.forEach((url) => URL.revokeObjectURL(url));
      newImageUrls.current = [];
      setNewImages([]);
      setExistingImages(result.images);
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không gửi được đánh giá. Vui lòng thử lại.");
    } finally { setBusy(false); }
  }

  async function removeReview() {
    setBusy(true); setError(""); setNotice("");
    try {
      const path = `/catalog/products/${encodeURIComponent(slug)}/reviews${guestToken ? "/guest" : ""}`;
      await browserApi(path, {
        method: "DELETE",
        skipAuth: Boolean(guestToken),
        ...(guestToken ? { body: JSON.stringify({ token: guestTokenRef.current }) } : {}),
      });
      if (guestToken) setGuestReview((current) => current ? { ...current, review: null } : current);
      else setMineResult((current) => current ? { ...current, data: { ...current.data, review: null } } : current);
      setRating(5); setContent(""); setExistingImages([]); setNewImages([]);
      setConfirmRemove(false); setEditing(false); setMenuOpen(false);
      setNotice("Đã gỡ đánh giá của bạn.");
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gỡ đánh giá. Vui lòng thử lại.");
    } finally { setBusy(false); }
  }

  function editOwnReview() {
    if (!ownReview) return;
    setRating(ownReview.rating); setContent(ownReview.content ?? ""); setExistingImages(ownReview.images);
    setNewImages([]); setEditing(true); setMenuOpen(false); setNotice(""); setError("");
  }

  function cancelEdit() {
    newImageUrls.current.forEach((url) => URL.revokeObjectURL(url));
    newImageUrls.current = [];
    setNewImages([]);
    setRating(ownReview?.rating ?? 5); setContent(ownReview?.content ?? ""); setExistingImages(ownReview?.images ?? []);
    setEditing(false); setError("");
  }

  return (
    <section id="danh-gia" className="mt-8 bg-white p-5 shadow-[0_12px_35px_rgba(15,23,42,0.06)] sm:p-8" aria-labelledby="product-reviews-title">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 id="product-reviews-title" className="text-xl font-black text-[#202822] sm:text-2xl">Đánh giá sản phẩm</h2>
          <p className="mt-1 text-sm text-slate-500">Chia sẻ trải nghiệm sau khi mua và nhận sản phẩm.</p>
        </div>
        <div className="flex items-center gap-2" aria-label={`${data?.averageRating.toFixed(1) ?? "0.0"} trên 5 sao, ${data?.total ?? 0} đánh giá`}>
          <Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden="true" />
          <strong className="text-lg text-slate-900">{data?.averageRating.toFixed(1) ?? "0.0"}</strong>
          <span className="text-sm text-slate-500">({data?.total ?? 0} đánh giá)</span>
        </div>
      </div>

      {guestReview && <p className="mt-5 rounded-md bg-[#edf7dc] p-3 text-sm text-[#293c33]">Bạn đang đánh giá <strong>{guestReview.productName}</strong> qua liên kết gửi đến email đặt hàng.</p>}
      {authStatus === "anonymous" && !guestToken && <p className="mt-5 text-sm text-slate-600"><a className="font-semibold text-vnx-primary underline" href={`/dang-nhap?redirect=${encodeURIComponent(`/${slug}/`)}`}>Đăng nhập</a> để kiểm tra quyền đánh giá sản phẩm đã mua.</p>}
      {authStatus === "authenticated" && userRole === "ADMIN" && !guestReview && <p className="mt-5 rounded-md bg-slate-50 p-4 text-sm text-slate-600">Tài khoản quản trị không thể gửi đánh giá. Vui lòng dùng tài khoản khách hàng đã mua sản phẩm.</p>}
      {ownReview && (
        <article className="mt-5 rounded-md border border-[#e8ece3] bg-[#edf7dc]/50 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-bold text-slate-800">Đánh giá của bạn</span>
                <span className="flex" aria-label={`${ownReview.rating} trên 5 sao`}>{[1, 2, 3, 4, 5].map((value) => <Star key={value} className={`h-3.5 w-3.5 ${value <= ownReview.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} aria-hidden="true" />)}</span>
                <time className="text-xs text-slate-500" dateTime={ownReview.createdAt}>{new Date(ownReview.updatedAt ?? ownReview.createdAt).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" })}</time>
              </div>
              {ownReview.content && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{ownReview.content}</p>}
              {ownReview.images.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{ownReview.images.map((image) => <a key={image.key} href={image.url} target="_blank" rel="noreferrer" aria-label="Mở ảnh đánh giá kích thước đầy đủ"><Image width={80} height={80} unoptimized src={image.url} alt="Ảnh bạn gửi trong đánh giá" loading="lazy" className="h-20 w-20 rounded border border-slate-200 object-cover" /></a>)}</div>}
            </div>
            <div ref={actionMenuRef} className="relative shrink-0">
              <button type="button" aria-label="Tùy chọn đánh giá của bạn" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls="own-review-actions" onClick={() => setMenuOpen((open) => !open)} className="grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] text-slate-600 hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary"><MoreVertical className="h-5 w-5" aria-hidden="true" /></button>
              <div id="own-review-actions" role="menu" aria-hidden={!menuOpen} inert={!menuOpen} data-open={menuOpen} className={`dropdown-curtain absolute right-0 top-10 z-20 w-44 origin-top-right rounded-[4px] border border-slate-200 bg-white p-1 shadow-lg ${menuOpen ? "" : "pointer-events-none"}`}>
                <button type="button" role="menuitem" onClick={editOwnReview} className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded px-3 text-left text-sm text-slate-700 hover:bg-slate-50"><Pencil className="h-4 w-4" aria-hidden="true" />Cập nhật</button>
                <button type="button" role="menuitem" onClick={() => { setConfirmRemove(true); setMenuOpen(false); }} className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded px-3 text-left text-sm text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" aria-hidden="true" />Gỡ đánh giá</button>
              </div>
            </div>
          </div>
        </article>
      )}
      {showReviewForm && (
        <form onSubmit={submitReview} className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-bold text-slate-800">{ownReview ? "Cập nhật đánh giá của bạn" : "Bạn đã nhận sản phẩm này? Hãy đánh giá nhé"}</p>{ownReview && <button type="button" onClick={cancelEdit} className="min-h-9 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100">Hủy</button>}</div>
          <div className="mt-3 flex gap-1" role="group" aria-label="Chọn số sao">
            {[1, 2, 3, 4, 5].map((value) => (
              <button key={value} type="button" aria-pressed={rating === value} aria-label={`${value} sao`} onClick={() => setRating(value)} className="cursor-pointer rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary">
                <Star className={`h-6 w-6 ${value <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} aria-hidden="true" />
              </button>
            ))}
          </div>
          <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor={`review-content-${slug}`}>Nhận xét (không bắt buộc)</label>
          <textarea id={`review-content-${slug}`} value={content} onChange={(event) => setContent(event.target.value)} maxLength={1500} rows={3} className="mt-1 w-full rounded-md border border-slate-300 bg-white p-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-vnx-primary/15" placeholder="Chia sẻ cảm nhận của bạn về sản phẩm..." />
          <div className="mt-3">
            <label htmlFor={`review-images-${slug}`} className="cursor-pointer text-sm font-semibold text-vnx-primary hover:underline">Thêm ảnh đánh giá</label>
            <input id={`review-images-${slug}`} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(event) => {
              const files = Array.from(event.target.files ?? []).slice(0, Math.max(0, 3 - existingImages.length - newImages.length));
              const added = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
              newImageUrls.current.push(...added.map(({ url }) => url));
              setNewImages((current) => [...current, ...added]);
              event.target.value = "";
            }} />
            <p className="mt-1 text-xs text-slate-500">Tối đa 3 ảnh, mỗi ảnh không quá 5 MB.</p>
            {(existingImages.length > 0 || newImages.length > 0) && <div className="mt-2 flex flex-wrap gap-2">
              {existingImages.map((image) => <div key={image.key} className="relative"><Image width={80} height={80} unoptimized src={image.url} alt="Ảnh đánh giá đã chọn" className="h-16 w-16 rounded border border-slate-200 object-cover" /><button type="button" aria-label="Bỏ ảnh đánh giá" onClick={() => setExistingImages((current) => current.filter((item) => item.key !== image.key))} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 cursor-pointer place-items-center rounded-full bg-slate-800 text-xs text-white">×</button></div>)}
              {newImages.map(({ file, url }) => <div key={url} className="relative"><Image width={80} height={80} unoptimized src={url} alt={`Ảnh xem trước ${file.name}`} className="h-16 w-16 rounded border border-slate-200 object-cover" /><button type="button" aria-label="Bỏ ảnh đánh giá" onClick={() => { URL.revokeObjectURL(url); newImageUrls.current = newImageUrls.current.filter((item) => item !== url); setNewImages((current) => current.filter((item) => item.url !== url)); }} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 cursor-pointer place-items-center rounded-full bg-slate-800 text-xs text-white">×</button></div>)}
            </div>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy || (guestToken !== "" && !guestReview)} className="min-h-10 cursor-pointer rounded-[2px] bg-vnx-primary px-5 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-60">{busy ? "Đang gửi..." : ownReview ? "Lưu đánh giá" : "Gửi đánh giá"}</button>
          </div>
        </form>
      )}
      {authStatus === "authenticated" && userRole === "CUSTOMER" && mine && !mine.eligible && <p className="mt-5 rounded-md bg-slate-50 p-4 text-sm text-slate-600">Hãy mua và trải nghiệm sản phẩm — bạn có thể chia sẻ đánh giá sau khi đơn hàng hoàn tất.</p>}
      {error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}
      {notice && <p className="mt-4 text-sm font-medium text-emerald-700" role="status">{notice}</p>}
      {confirmRemove && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/55 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setConfirmRemove(false); }}>
        <section role="alertdialog" aria-modal="true" aria-labelledby="remove-review-title" aria-describedby="remove-review-description" className="w-full max-w-md rounded-md bg-white p-5 shadow-2xl sm:p-6">
          <h3 id="remove-review-title" className="text-lg font-bold text-slate-900">Gỡ đánh giá?</h3>
          <p id="remove-review-description" className="mt-2 text-sm leading-6 text-slate-600">Đánh giá và ảnh kèm theo sẽ bị xóa. Bạn có thể gửi đánh giá mới sau.</p>
          {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setConfirmRemove(false)} className="min-h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Giữ lại</button><button type="button" disabled={busy} onClick={removeReview} className="min-h-10 cursor-pointer rounded-[2px] bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60">{busy ? "Đang gỡ..." : "Gỡ đánh giá"}</button></div>
        </section>
      </div>}

      <div className="mt-5 divide-y divide-slate-100">
        {displayedReviews.map((review) => (
          <article key={review.id} className="py-4 first:pt-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm font-semibold text-slate-800">{review.displayName}</span>
              <span className="flex" aria-label={`${review.rating} trên 5 sao`}>{[1, 2, 3, 4, 5].map((value) => <Star key={value} className={`h-3.5 w-3.5 ${value <= review.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} aria-hidden="true" />)}</span>
              <time className="text-xs text-slate-500" dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" })}</time>
            </div>
            {review.content && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{review.content}</p>}
            {review.images.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{review.images.map((image) => <a key={image.key} href={image.url} target="_blank" rel="noreferrer" aria-label="Mở ảnh đánh giá kích thước đầy đủ"><Image width={80} height={80} unoptimized src={image.url} alt="Ảnh khách gửi trong đánh giá" loading="lazy" className="h-20 w-20 rounded border border-slate-200 object-cover" /></a>)}</div>}
          </article>
        ))}
        {data && data.total === 0 && <p className="py-5 text-sm text-slate-500">{guestReview || (authStatus === "authenticated" && mine?.eligible) ? "Chưa có đánh giá. Hãy là người đầu tiên chia sẻ trải nghiệm." : "Sản phẩm chưa có đánh giá."}</p>}
      </div>
      {reviews.length > visibleReviewCount && <button type="button" onClick={() => setShowAllReviews(true)} className="mt-4 min-h-10 cursor-pointer rounded-[2px] border border-vnx-primary px-4 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc]">{data?.total && data.total > reviews.length ? `Xem ${reviews.length} đánh giá gần nhất` : `Xem tất cả ${reviews.length} đánh giá`}</button>}

      {showAllReviews && data && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAllReviews(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="all-product-reviews-title" className="flex max-h-[90dvh] w-full max-w-3xl flex-col rounded-[2px] bg-white shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
              <div>
                <h3 id="all-product-reviews-title" className="text-lg font-bold text-[#202822]">Tất cả đánh giá</h3>
                <p className="mt-0.5 text-xs text-slate-500">{reviews.length} đánh giá gần nhất</p>
              </div>
              <button type="button" aria-label="Đóng danh sách đánh giá" onClick={() => setShowAllReviews(false)} className="grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X className="h-5 w-5" aria-hidden="true" /></button>
            </header>
            <div className="overflow-y-auto px-5 py-2 sm:px-6">
              {reviews.map((review) => (
                <article key={review.id} className="border-b border-slate-100 py-4 last:border-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm font-semibold text-slate-800">{review.displayName}</span>
                    <span className="flex" aria-label={`${review.rating} trên 5 sao`}>{[1, 2, 3, 4, 5].map((value) => <Star key={value} className={`h-3.5 w-3.5 ${value <= review.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} aria-hidden="true" />)}</span>
                    <time className="text-xs text-slate-500" dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" })}</time>
                  </div>
                  {review.content && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{review.content}</p>}
                  {review.images.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{review.images.map((image) => <a key={image.key} href={image.url} target="_blank" rel="noreferrer" aria-label="Mở ảnh đánh giá kích thước đầy đủ"><Image width={80} height={80} unoptimized src={image.url} alt="Ảnh khách gửi trong đánh giá" loading="lazy" className="h-20 w-20 rounded border border-slate-200 object-cover" /></a>)}</div>}
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
