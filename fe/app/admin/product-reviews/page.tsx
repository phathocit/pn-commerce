"use client";

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Eye, EyeOff, RefreshCw, Search, Star } from 'lucide-react';
import { getAdminProductReviews, setAdminProductReviewVisibility, type AdminProductReview, type AdminProductReviewPage } from '@/lib/api/admin-product-reviews';
import { AdminScrollArea } from '../components/admin-scroll-area';
import { AdminTableLoadingRows } from '@/components/shared/route-skeletons';

const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

export default function AdminProductReviewsPage() {
  const searchParams = useSearchParams();
  const reviewId = searchParams.get('reviewId') ?? '';
  const [result, setResult] = useState<AdminProductReviewPage | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [rating, setRating] = useState('');
  const [visibility, setVisibility] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reload, setReload] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openProducts, setOpenProducts] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(searchInput.trim()); setPage(1); }, 450);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true); setError('');
      getAdminProductReviews({ page, q: query, rating, visibility, fromDate, toDate, reviewId })
        .then((data) => { if (active) setResult(data); })
        .catch((cause: Error) => { if (active) setError(cause.message || 'Không tải được đánh giá sản phẩm.'); })
        .finally(() => { if (active) setLoading(false); });
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [page, query, rating, visibility, fromDate, toDate, reviewId, reload]);

  useEffect(() => {
    const review = result?.data.find((item) => item.id === reviewId);
    if (!review) return;
    const timer = window.setTimeout(() => document.getElementById(`product-review-${review.id}`)?.scrollIntoView({ block: 'center' }), 0);
    return () => window.clearTimeout(timer);
  }, [result, reviewId]);

  async function changeVisibility(review: AdminProductReview) {
    setBusyId(review.id); setError(''); setNotice('');
    try {
      const updated = await setAdminProductReviewVisibility(review.id, !review.isVisible);
      setResult((current) => current ? { ...current, data: current.data.map((item) => item.id === updated.id ? { ...item, isVisible: updated.isVisible } : item) } : current);
      setNotice(updated.isVisible ? 'Đã khôi phục đánh giá hiển thị với khách.' : 'Đã ẩn đánh giá khỏi trang sản phẩm.');
      if (visibility && updated.isVisible !== (visibility === 'VISIBLE')) setReload((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không cập nhật được trạng thái đánh giá.'); }
    finally { setBusyId(null); }
  }

  const totalPages = Math.max(1, result?.meta.totalPages ?? 1);
  const hasFilters = Boolean(query || rating || visibility || fromDate || toDate);
  const productGroups = Array.from((result?.data ?? []).reduce((groups, review) => {
    const group = groups.get(review.product.id) ?? { product: review.product, reviews: [] as AdminProductReview[] };
    group.reviews.push(review);
    groups.set(review.product.id, group);
    return groups;
  }, new Map<string, { product: AdminProductReview['product']; reviews: AdminProductReview[] }>()).values());

  return <section className="flex h-full min-h-0 w-full flex-col gap-4">
    <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-slate-900">Đánh giá sản phẩm</h1><p className="mt-1 text-sm text-slate-500">Xem đánh giá của khách và quản lý nội dung hiển thị trên trang sản phẩm.</p></div>
      <button type="button" onClick={() => setReload((value) => value + 1)} disabled={loading} title="Làm mới" aria-label="Làm mới đánh giá" className="grid h-10 w-10 cursor-pointer place-items-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
    </div>
    {error && <p role="alert" className="shrink-0 rounded-[2px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="flex shrink-0 items-center gap-2 rounded-[2px] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4" />{notice}</p>}

    <div className="flex shrink-0 flex-col gap-2 rounded-[2px] border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex min-w-[220px] flex-1"><span className="sr-only">Tìm đánh giá</span><Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Sản phẩm, nội dung, tên hoặc email khách..." className="h-10 w-full rounded-[2px] border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-vnx-primary" /></label>
        <select aria-label="Lọc theo số sao" value={rating} onChange={(event) => { setPage(1); setRating(event.target.value); }} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả số sao</option>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} sao</option>)}</select>
        <select aria-label="Lọc theo trạng thái hiển thị" value={visibility} onChange={(event) => { setPage(1); setVisibility(event.target.value); }} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả trạng thái</option><option value="VISIBLE">Đang hiển thị</option><option value="HIDDEN">Đã ẩn</option></select>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600"><span>Từ ngày</span><input type="date" value={fromDate} max={toDate || undefined} onChange={(event) => { setPage(1); setFromDate(event.target.value); }} className="h-10 rounded-[2px] border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800" /></label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600"><span>Đến ngày</span><input type="date" value={toDate} min={fromDate || undefined} onChange={(event) => { setPage(1); setToDate(event.target.value); }} className="h-10 rounded-[2px] border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800" /></label>
      </div>
      <p className="px-1 text-xs text-slate-500">{loading ? 'Đang tìm đánh giá...' : `${result?.meta.total ?? 0} đánh giá phù hợp`}{hasFilters ? ' với bộ lọc hiện tại' : ''}</p>
    </div>

    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white">
      <AdminScrollArea>
        <table className="w-full min-w-[850px] border-collapse text-left text-sm">
          <thead className="sticky top-0 z-[1] bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Đánh giá</th><th className="px-4 py-3">Khách hàng</th><th className="px-4 py-3">Thời gian</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead>
          {loading && <tbody><AdminTableLoadingRows columns={5} rows={5} /></tbody>}
          {loading && <tbody><AdminTableLoadingRows columns={5} rows={5} /></tbody>}
          {!loading && productGroups.map(({ product, reviews }) => {
            const isOpen = openProducts.has(product.id) || reviews.some((review) => review.id === reviewId);
            const summary = result?.meta.productSummaries?.[product.id];
            return <tbody key={product.id} className="divide-y divide-slate-100">
              <tr className="bg-white">
                <td colSpan={5} className="p-0"><button type="button" aria-expanded={isOpen} onClick={() => setOpenProducts((current) => { const next = new Set(current); if (next.has(product.id)) next.delete(product.id); else next.add(product.id); return next; })} className="flex min-h-16 w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vnx-primary">
                  <span className="flex min-w-0 items-center gap-3"><ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" /><span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{product.name}</span><span className="mt-0.5 block truncate text-xs font-normal text-slate-500">{product.slug}</span></span></span>
                  <span className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 text-xs"><span className="inline-flex items-center gap-1.5 font-bold text-slate-800"><Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />{summary ? `${summary.averageRating.toFixed(1)}/5` : '—'} <span className="font-normal text-slate-500">điểm trung bình</span></span><span className="font-semibold text-slate-700">{summary ? `${summary.total} lượt đánh giá` : 'Đang tải thống kê'}</span>{summary && summary.lowRatingCount > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 font-bold text-rose-700 ring-1 ring-inset ring-rose-200"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{summary.lowRatingCount} đánh giá 3 sao trở xuống</span>}</span>
                </button></td>
              </tr>
              {isOpen && reviews.map((review) => <tr key={review.id} id={`product-review-${review.id}`} className={`align-top hover:bg-slate-50 ${review.rating <= 3 ? 'border-l-2 border-l-rose-400 bg-rose-50/40' : 'bg-slate-50/50'}`}>
                <td className="max-w-[480px] px-4 py-3 pl-11"><span className="inline-flex items-center gap-1.5 font-bold text-slate-800"><Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />{review.rating}/5</span>{review.rating <= 3 && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800"><AlertTriangle className="h-3 w-3" aria-hidden="true" />Cần chú ý</span>}<p className="mt-1 whitespace-pre-line text-sm leading-5 text-slate-700">{review.content || <span className="italic text-slate-400">Không có nhận xét</span>}</p>{review.images.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{review.images.map((image) => <a key={image.key} href={image.url} target="_blank" rel="noreferrer" aria-label="Mở ảnh đánh giá kích thước đầy đủ"><Image width={80} height={80} unoptimized src={image.url} alt="Ảnh khách gửi trong đánh giá" loading="lazy" className="h-14 w-14 rounded border border-slate-200 object-cover" /></a>)}</div>}</td>
                <td className="px-4 py-3"><p className="font-medium text-slate-800">{review.user?.fullName ?? review.orderItem?.order.receiverName ?? 'Khách vãng lai'}</p><p className="mt-1 text-xs text-slate-500">{review.user?.email ?? review.orderItem?.order.receiverEmail ?? 'Không có email liên kết'}</p>{review.orderItem?.order.orderCode && <p className="mt-1 text-xs text-slate-400">Đơn {review.orderItem.order.orderCode}</p>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{dateTime(review.createdAt)}</td>
                <td className="px-4 py-3"><span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${review.isVisible ? 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200' : 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200'}`}>{review.isVisible ? 'Đang hiển thị' : 'Đã ẩn'}</span></td>
                <td className="px-4 py-3 text-right"><button type="button" onClick={() => void changeVisibility(review)} disabled={busyId === review.id} className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] border px-3 text-xs font-semibold disabled:cursor-wait disabled:opacity-50 ${review.isVisible ? 'border-slate-300 text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700' : 'border-emerald-200 text-emerald-800 hover:bg-emerald-50'}`}>{review.isVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{busyId === review.id ? 'Đang lưu…' : review.isVisible ? 'Ẩn đánh giá' : 'Khôi phục'}</button></td>
              </tr>)}
            </tbody>;
          })}
          {!loading && !error && productGroups.length === 0 && <tbody><tr><td colSpan={5} className="p-12 text-center text-sm text-slate-500">Không có đánh giá phù hợp.</td></tr></tbody>}
        </table>
      </AdminScrollArea>
      <div className="flex shrink-0 items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500"><span>Trang {result?.meta.page ?? page} / {totalPages}</span><div className="flex items-center gap-1"><button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading} aria-label="Trang trước" className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] border border-slate-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button><button type="button" onClick={() => setPage((value) => value + 1)} disabled={page >= totalPages || loading} aria-label="Trang sau" className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] border border-slate-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button></div></div>
    </div>
  </section>;
}
