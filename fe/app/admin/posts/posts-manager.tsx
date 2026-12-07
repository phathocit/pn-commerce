'use client';

import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Eye, FilePlus2, Search, Trash2, X } from 'lucide-react';
import { deleteAdminPost, getAdminPosts, type PostKind, type PostRecord, type PostStatus } from '@/lib/api/posts';
import { getMediaUrl } from '@/lib/api/products';
import { RichContent } from '@/features/posts/components/rich-content';
import { AdminPagination } from '../components/admin-list-controls';
import { AdminScrollArea } from '../components/admin-scroll-area';

const KIND: Record<PostKind, string> = { ARTICLE: 'Bài viết', PRODUCT_INTRO: 'Giới thiệu sản phẩm' };
const STATUS: Record<PostStatus, string> = { DRAFT: 'Bản nháp', PUBLISHED: 'Đã xuất bản', ARCHIVED: 'Đã lưu trữ' };
const formatDateTime = (value: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));

export function PostsManager() {
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [categoryTotal, setCategoryTotal] = useState(0);
  const [categoryFacets, setCategoryFacets] = useState<{ id: string; name: string; count: number }[]>([]);
  const [kindTotal, setKindTotal] = useState(0);
  const [kindFacets, setKindFacets] = useState<{ value: PostKind; count: number }[]>([]);
  const [statusTotal, setStatusTotal] = useState(0);
  const [statusFacets, setStatusFacets] = useState<{ value: PostStatus; count: number }[]>([]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [dateField, setDateField] = useState<'updatedAt' | 'publishedAt'>('updatedAt');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadVersion, setReloadVersion] = useState(0);
  const [previewPost, setPreviewPost] = useState<PostRecord | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 450);
    return () => window.clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (kind) params.set('kind', kind);
    if (status) params.set('status', status);
    if (categoryId) params.set('categoryId', categoryId);
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    params.set('dateField', dateField);
    getAdminPosts(params.toString()).then((result) => { if (active) { setPosts(result.items); setPages(Math.max(1, result.totalPages)); setTotal(result.total); setCategoryTotal(result.categoryTotal ?? result.total); setCategoryFacets(result.categoryFacets ?? []); setKindTotal(result.kindTotal ?? result.total); setKindFacets(result.kindFacets ?? []); setStatusTotal(result.statusTotal ?? result.total); setStatusFacets(result.statusFacets ?? []); setError(''); } }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Không tải được danh sách.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, debouncedQuery, kind, status, categoryId, dateField, fromDate, toDate, reloadVersion]);

  const remove = async (post: PostRecord) => {
    if (!window.confirm(`Chuyển “${post.title}” vào thùng rác?`)) return;
    try { await deleteAdminPost(post.id); setReloadVersion((version) => version + 1); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể xóa bài viết.'); }
  };

  return <div className="flex h-full min-h-0 w-full flex-col gap-4">
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold text-slate-900">Bài viết</h1><p className="mt-1 text-sm text-slate-500">Quản lý bài kiến thức và nội dung giới thiệu sản phẩm.</p></div><Link href="/admin/posts/new" className="inline-flex h-10 items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover"><FilePlus2 size={17} /> Tạo bài viết</Link></div>
    <div className="flex shrink-0 flex-col gap-2 rounded-[2px] border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap gap-2 xl:flex-nowrap">
      <div className="relative min-w-[140px] flex-[1_1_240px] xl:max-w-[280px]"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Tìm tiêu đề hoặc slug" className="h-10 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm" /></div>
      <select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} className="h-10 min-w-[125px] flex-[1_1_140px] rounded-[2px] border border-slate-300 bg-white px-2 text-sm"><option value="">Tất cả loại bài ({kindTotal})</option>{kindFacets.map((item) => <option key={item.value} value={item.value}>{KIND[item.value]} ({item.count})</option>)}</select>
      <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 min-w-[135px] flex-[1_1_150px] rounded-[2px] border border-slate-300 bg-white px-2 text-sm"><option value="">Tất cả trạng thái ({statusTotal})</option>{statusFacets.map((item) => <option key={item.value} value={item.value}>{STATUS[item.value]} ({item.count})</option>)}</select>
      <select aria-label="Lọc theo danh mục bài viết" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} className="h-10 min-w-[150px] flex-[1_1_170px] rounded-[2px] border border-slate-300 bg-white px-2 text-sm"><option value="">Tất cả danh mục ({categoryTotal})</option>{categoryFacets.map((category) => <option key={category.id} value={category.id}>{category.name} ({category.count})</option>)}</select>
      <select aria-label="Chọn loại ngày lọc" value={dateField} onChange={(e) => { setDateField(e.target.value as 'updatedAt' | 'publishedAt'); setPage(1); }} className="h-10 min-w-[125px] flex-[1_1_140px] rounded-[2px] border border-slate-300 bg-white px-2 text-sm"><option value="updatedAt">Ngày cập nhật</option><option value="publishedAt">Ngày xuất bản</option></select>
      <label className="flex h-10 min-w-[140px] flex-[1_1_150px] items-center gap-1.5 rounded-[2px] border border-slate-300 px-2 text-xs text-slate-500">Từ<input aria-label="Từ ngày" type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} className="min-w-0 w-full bg-transparent text-sm text-slate-800" /></label>
      <label className="flex h-10 min-w-[140px] flex-[1_1_150px] items-center gap-1.5 rounded-[2px] border border-slate-300 px-2 text-xs text-slate-500">Đến<input aria-label="Đến ngày" type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} className="min-w-0 w-full bg-transparent text-sm text-slate-800" /></label>
      <button type="button" title="Làm mới" aria-label="Làm mới danh sách" onClick={() => setReloadVersion((v) => v + 1)} className="inline-flex h-10 w-10 items-center justify-center rounded-[2px] border border-slate-300 hover:bg-slate-50"><span className="sr-only">Làm mới</span><svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9a7 7 0 0 1 12-2L20 12M4 12l2.5 5a7 7 0 0 0 12-2"/></svg></button>
      </div>
      <div className="flex min-h-7 items-center justify-start border-t border-slate-100 pt-2 text-sm text-slate-500">{total} bài phù hợp</div>
    </div>
    {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-sm"><AdminScrollArea><div className="overflow-x-auto"><table className="w-full min-w-[1280px] text-left text-sm"><thead className="sticky top-0 z-[1] border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Tiêu đề</th><th className="px-4 py-3">Loại</th><th className="px-4 py-3">Danh mục</th><th className="px-4 py-3">Người viết</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Ngày cập nhật</th><th className="px-4 py-3">Ngày xuất bản</th><th className="px-4 py-3 text-right">Thao tác</th></tr></thead><tbody className="divide-y divide-slate-100">{loading ? <AdminTableLoadingRows columns={8} rows={5} /> : posts.length === 0 ? <tr><td colSpan={8} className="px-5 py-12 text-center text-slate-500">Chưa có bài viết phù hợp.</td></tr> : posts.map((post) => <tr key={post.id} className="hover:bg-slate-50"><td className="max-w-sm px-5 py-4"><Link href={`/admin/posts/${post.id}`} className="font-bold text-slate-900 hover:text-vnx-primary">{post.title || 'Chưa có tiêu đề'}</Link><p className="mt-1 truncate text-xs text-slate-500">{post.kind === 'ARTICLE' ? `/bai-viet/${post.slug ?? ''}/` : post.productForIntro ? `/${post.productForIntro.slug}/` : post.productIntroLinks?.[0]?.product ? `/${post.productIntroLinks[0].product.slug}/` : 'Chưa gắn sản phẩm'}</p></td><td className="px-4 py-4">{KIND[post.kind]}</td><td className="px-4 py-4">{post.categories.map(({ category }) => category.name).join(', ') || '—'}</td><td className="px-4 py-4">{post.author?.fullName || 'Ban biên tập PNTECH'}</td><td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${post.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : post.status === 'ARCHIVED' ? 'bg-slate-200 text-slate-600' : 'bg-amber-100 text-amber-800'}`}>{STATUS[post.status]}</span></td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{formatDateTime(post.updatedAt)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{post.publishedAt ? formatDateTime(post.publishedAt) : '—'}</td><td className="px-4 py-4 text-right"><div className="inline-flex items-center gap-3"><button type="button" onClick={() => setPreviewPost(post)} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-vnx-primary hover:underline"><Eye size={15} /> Xem</button><Link href={`/admin/posts/${post.id}`} className="font-semibold text-slate-700 hover:text-vnx-primary">Sửa</Link><button type="button" onClick={() => void remove(post)} aria-label="Chuyển vào thùng rác" className="rounded p-1.5 text-red-600 hover:bg-red-50"><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div></AdminScrollArea><AdminPagination page={page} pages={pages} total={total} label="bài viết" onPageChange={setPage}/></div>
    {previewPost && <div className="fixed inset-0 z-[100] overflow-y-auto bg-slate-100" role="dialog" aria-modal="true" aria-label={`Xem trước: ${previewPost.title}`}><div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 shadow-sm"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bản xem trước · {KIND[previewPost.kind]}</p><p className="text-sm text-slate-600">{previewPost.status === 'PUBLISHED' ? 'Nội dung hiện tại trên hệ thống' : 'Bản nháp — chỉ quản trị viên xem được'}</p></div><button type="button" onClick={() => setPreviewPost(null)} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50"><X size={16} /> Đóng</button></div><article className="mx-auto my-8 max-w-4xl rounded-[2px] bg-white px-6 py-10 shadow-sm sm:px-12"><div className="mb-5 flex flex-wrap gap-2">{previewPost.categories.map(({ category }) => <span key={category.id} className="rounded-[2px] bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{category.name}</span>)}</div><h1 className="text-3xl font-black leading-tight text-slate-950 sm:text-4xl">{previewPost.title || 'Tiêu đề bài viết'}</h1>{previewPost.excerpt && <p className="mt-4 text-lg leading-8 text-slate-600">{previewPost.excerpt}</p>}<div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500"><span>{previewPost.author?.fullName || 'Ban biên tập PNTECH'}</span>{previewPost.publishedAt && <time dateTime={previewPost.publishedAt}>{formatDateTime(previewPost.publishedAt)}</time>}</div>{previewPost.featuredImageKey && <div className="relative mt-7 aspect-[16/8] overflow-hidden rounded-[2px] bg-slate-100"><Image src={getMediaUrl(previewPost.featuredImageKey)} alt={previewPost.featuredImageAlt || previewPost.title} fill sizes="(max-width: 768px) 100vw, 900px" className="object-contain" /></div>}<RichContent content={previewPost.content} className="mt-8" /><div className="mt-10 flex flex-wrap gap-2 border-t border-slate-200 pt-5">{previewPost.tags.map(({ tag }) => <span key={tag.id} className="rounded-[2px] bg-slate-100 px-2.5 py-1.5 text-sm text-slate-600">#{tag.name}</span>)}</div></article></div>}
  </div>;
}
