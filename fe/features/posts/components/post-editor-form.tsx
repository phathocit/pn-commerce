'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Crop, Eye, Loader2, Plus, Save, Search, Send, Trash2, Upload, X } from 'lucide-react';
import { PostRichEditor } from './post-rich-editor';
import { ImageCropDialog } from './image-crop-dialog';
import { RichContent } from './rich-content';
import { toast } from '@/components/shared/toast';
import { deleteAdminPost, getAdminPost, getPostOptions, saveAdminPost, saveAdminPostCategory, saveAdminPostTag, searchAdminPostProducts, type PostKind, type PostOptions, type PostPayload, type PostRecord, type PostStatus } from '@/lib/api/posts';
import { uploadStorageImage } from '@/lib/api/admin';
import { getMediaUrl } from '@/lib/api/products';

const EMPTY: PostPayload = { kind: 'ARTICLE', title: '', slug: '', excerpt: '', content: { type: 'doc', content: [{ type: 'paragraph' }] }, featuredImageKey: null, featuredImageAlt: '', seoTitle: '', seoDescription: '', status: 'DRAFT', authorId: null, categoryIds: [], tagIds: [], relatedPostIds: [], mainProductId: null };
const slugify = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function countPostImages(featuredImageKey: string | null | undefined, content: unknown) {
  const sources = new Set<string>();
  if (featuredImageKey) sources.add(featuredImageKey);
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const node = value as Record<string, unknown>;
    const attrs = node.attrs && typeof node.attrs === 'object' ? node.attrs as Record<string, unknown> : null;
    if (node.type === 'image' && typeof attrs?.src === 'string') sources.add(attrs.src);
    if (Array.isArray(node.content)) node.content.forEach(visit);
  };
  visit(content);
  return sources.size;
}

export function PostEditorForm({ postId, fixedProduct, onSaved, onCancel }: { postId?: string; fixedProduct?: { id: string; name: string; slug: string; status: string }; onSaved?: (post: PostRecord) => void; onCancel?: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState<PostPayload>(EMPTY);
  const [record, setRecord] = useState<PostRecord | null>(null);
  const [options, setOptions] = useState<PostOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [featuredCropFile, setFeaturedCropFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [productQuery, setProductQuery] = useState('');
  const [productResults, setProductResults] = useState<{ id: string; name: string; slug: string; status: string }[]>([]);
  const [productSearchState, setProductSearchState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [selectedProduct, setSelectedProduct] = useState<{ id: string; name: string; slug: string; status: string } | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [tagQuery, setTagQuery] = useState('');
  const [relatedPostQuery, setRelatedPostQuery] = useState('');
  const [quickAddKind, setQuickAddKind] = useState<'category' | 'tag' | null>(null);
  const [quickAddName, setQuickAddName] = useState('');
  const [quickAddError, setQuickAddError] = useState('');
  const [quickAddSaving, setQuickAddSaving] = useState(false);

  useEffect(() => {
    if (!fixedProduct) return;
    const timer = window.setTimeout(() => setPortalTarget(document.body), 0);
    return () => window.clearTimeout(timer);
  }, [fixedProduct]);

  useEffect(() => {
    Promise.all([getPostOptions(), postId ? getAdminPost(postId) : Promise.resolve(null)])
      .then(([postOptions, existing]) => {
        setOptions(postOptions);
        if (!existing && fixedProduct) {
          setSelectedProduct(fixedProduct);
          setForm((current) => ({ ...current, kind: 'PRODUCT_INTRO', mainProductId: fixedProduct.id }));
        }
        if (existing) {
          setRecord(existing);
          const linkedProduct = existing.productForIntro ?? existing.productIntroLinks?.[0]?.product ?? null;
          setSelectedProduct(linkedProduct);
          setForm({
            kind: existing.kind, title: existing.title, slug: existing.slug ?? '', excerpt: existing.excerpt ?? '', content: existing.content,
            featuredImageKey: existing.featuredImageKey, featuredImageAlt: existing.featuredImageAlt ?? '', seoTitle: existing.seoTitle ?? '', seoDescription: existing.seoDescription ?? '', status: existing.status,
            authorId: existing.author?.id ?? null, categoryIds: existing.categories.map(({ category }) => category.id), tagIds: existing.tags.map(({ tag }) => tag.id), relatedPostIds: existing.relatedFrom.map(({ relatedPost }) => relatedPost.id), mainProductId: existing.productForIntro?.id ?? existing.productIntroLinks?.[0]?.product.id ?? null,
          });
          setSlugManuallyEdited(Boolean(existing.slug));
        }
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu bài viết.'))
      .finally(() => setLoading(false));
  }, [postId, fixedProduct]);

  const set = <K extends keyof PostPayload>(key: K, value: PostPayload[K]) => setForm((current) => ({ ...current, [key]: value }));
  const toggleId = (key: 'categoryIds' | 'tagIds' | 'relatedPostIds', id: string, checked: boolean) => setForm((current) => ({ ...current, [key]: checked ? [...current[key], id] : current[key].filter((value) => value !== id) }));
  const filteredTags = options?.tags.filter((tag) => tag.name.toLowerCase().includes(tagQuery.trim().toLowerCase())) ?? [];
  const filteredRelatedPosts = options?.relatedArticles.filter((post) => post.id !== postId && post.title.toLowerCase().includes(relatedPostQuery.trim().toLowerCase())) ?? [];
  const publishImageCount = countPostImages(form.featuredImageKey, form.content);

  const addTaxonomy = async (event: FormEvent) => {
    event.preventDefault();
    if (!quickAddKind || !quickAddName.trim()) return;
    setQuickAddSaving(true);
    setQuickAddError('');
    try {
      const created = quickAddKind === 'category'
        ? await saveAdminPostCategory({ name: quickAddName.trim() })
        : await saveAdminPostTag({ name: quickAddName.trim() });
      setOptions((current) => current && (quickAddKind === 'category'
        ? { ...current, categories: [...current.categories, created as PostOptions['categories'][number]] }
        : { ...current, tags: [...current.tags, created as PostOptions['tags'][number]] }));
      setForm((current) => quickAddKind === 'category'
        ? { ...current, categoryIds: [...new Set([...current.categoryIds, created.id])] }
        : { ...current, tagIds: [...new Set([...current.tagIds, created.id])] });
      toast.success(`Đã thêm và chọn ${quickAddKind === 'category' ? 'danh mục' : 'tag'}.`);
      setQuickAddKind(null);
      setQuickAddName('');
    } catch (cause) {
      setQuickAddError(cause instanceof Error ? cause.message : 'Không thể thêm mục này.');
    } finally {
      setQuickAddSaving(false);
    }
  };

  useEffect(() => {
    const query = productQuery.trim();
    if (query.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      searchAdminPostProducts(query)
        .then((results) => { if (active) { setProductResults(results); setProductSearchState('ready'); } })
        .catch(() => { if (active) setProductSearchState('error'); });
    }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [productQuery]);

  const uploadFeatured = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setFeaturedCropFile(file);
    event.target.value = '';
  };

  const editFeaturedImage = async () => {
    if (!form.featuredImageKey) return;
    try {
      const response = await fetch(getMediaUrl(form.featuredImageKey));
      if (!response.ok) throw new Error('Không tải được ảnh đại diện hiện tại.');
      const blob = await response.blob();
      const type = blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
      setFeaturedCropFile(new File([blob], form.featuredImageKey.split('/').pop() || 'featured-image.jpg', { type }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể mở ảnh đại diện để chỉnh sửa.');
    }
  };

  const submit = async (event: FormEvent, status: PostStatus) => {
    event.preventDefault(); setError('');
    if (status === 'PUBLISHED' && record?.status !== 'PUBLISHED' && (publishImageCount < 3 || publishImageCount > 6)) {
      setError(`Bài viết mới cần từ 3 đến 6 ảnh để xuất bản (hiện có ${publishImageCount} ảnh).`);
      return;
    }
    setSaving(true);
    try {
      const saved = await saveAdminPost({ ...form, mainProductId: fixedProduct?.id ?? form.mainProductId, status }, postId);
      setRecord(saved);
      setForm((current) => ({ ...current, status: saved.status, slug: saved.slug ?? '' }));
      toast.success(postId ? 'Đã cập nhật bài viết.' : 'Đã tạo bài viết.');
      if (fixedProduct) onSaved?.(saved);
      else if (!postId) router.replace(`/admin/posts/${saved.id}`);
      else router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không lưu được bài viết.'); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!postId || !window.confirm('Chuyển bài viết này vào thùng rác? Bài sẽ không còn hiển thị công khai.')) return;
    try { await deleteAdminPost(postId); router.push('/admin/posts'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể xóa bài viết.'); }
  };

  if (loading) return <div className="flex min-h-64 items-center justify-center text-slate-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Đang tải bài viết...</div>;
  if (!options) return <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-red-800">{error || 'Không tải được cấu hình bài viết.'}</div>;

  const editor = <>
    <form onSubmit={(event) => void submit(event, form.status)} className="w-full space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">{fixedProduct ? <div><h2 className="text-lg font-bold text-slate-900">Tạo bài giới thiệu sản phẩm</h2><p className="text-sm text-slate-500">Bài viết sẽ tự liên kết với {fixedProduct.name}.</p></div> : <Link href="/admin/posts" className="inline-flex items-center gap-2 text-sm font-semibold text-vnx-primary"><ArrowLeft size={16} /> Danh sách bài viết</Link>}<div className="flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={() => onCancel ? onCancel() : router.push('/admin/posts')} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><X size={16} /> Hủy</button><button type="button" onClick={() => setPreview(true)} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Eye size={16} /> Xem trước</button>{postId && <button type="button" onClick={() => void remove()} className="inline-flex h-10 items-center gap-2 rounded-md border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"><Trash2 size={16} /> Thùng rác</button>}<button type="submit" disabled={saving} onClick={(event) => { event.preventDefault(); void submit(event, 'DRAFT'); }} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Save size={16} /> Lưu nháp</button><button type="submit" disabled={saving || Boolean(fixedProduct && fixedProduct.status !== 'PUBLISHED')} title={fixedProduct && fixedProduct.status !== 'PUBLISHED' ? 'Chỉ xuất bản bài khi sản phẩm đã được xuất bản.' : undefined} onClick={(event) => { event.preventDefault(); void submit(event, 'PUBLISHED'); }} className="inline-flex h-10 items-center gap-2 rounded-md bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:opacity-50"><Send size={16} /> {form.status === 'PUBLISHED' ? 'Cập nhật xuất bản' : 'Xuất bản'}</button></div></div>
      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {record?.status === 'PUBLISHED' && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">Đã xuất bản lần đầu {record.publishedAt ? new Date(record.publishedAt).toLocaleString('vi-VN') : ''}. Lần xuất bản đầu được giữ nguyên khi cập nhật.</div>}
      {record?.status !== 'PUBLISHED' && <p className="text-xs text-slate-600">Bài viết mới cần 3–6 ảnh để xuất bản; tính cả ảnh đại diện và ảnh trong nội dung. Hiện có {publishImageCount} ảnh.</p>}

      <section className="grid min-w-0 w-full gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><h2 className="mb-4 text-lg font-bold text-slate-900">Tối ưu tìm kiếm (SEO)</h2><label className="mb-1 block text-sm font-semibold text-slate-700">SEO title</label><input maxLength={70} value={form.seoTitle ?? ''} onChange={(event) => set('seoTitle', event.target.value)} className="mb-4 w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" placeholder={form.title || 'Tiêu đề trên Google'} /><label className="mb-1 block text-sm font-semibold text-slate-700">SEO description</label><textarea rows={3} maxLength={180} value={form.seoDescription ?? ''} onChange={(event) => set('seoDescription', event.target.value)} className="w-full rounded-md border border-slate-300 p-3 text-sm" placeholder="Mô tả ngắn trong kết quả tìm kiếm" /></div>
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-bold text-slate-900">Thông tin nội dung</h2><p className="mt-1 text-sm text-slate-500">Nhập nội dung và chọn nơi bài viết sẽ xuất hiện.</p></div><div className="flex flex-wrap items-end gap-3"><label className="block"><span className="mb-1 block text-xs font-semibold text-slate-600">Tác giả</span><select aria-label="Tác giả bài viết" value={form.authorId ?? ''} onChange={(event) => set('authorId', event.target.value || null)} className="h-10 min-w-48 rounded-md border border-slate-300 bg-white px-3 text-sm"><option value="">Chọn tác giả</option>{options.authors.map((author) => <option key={author.id} value={author.id}>{author.fullName}</option>)}</select></label>{!fixedProduct && <select aria-label="Loại bài viết" value={form.kind} onChange={(event) => { const kind = event.target.value as PostKind; if (form.kind !== kind && record?.status === 'PUBLISHED' && !window.confirm('Đổi loại bài có thể gỡ nội dung giới thiệu khỏi trang sản phẩm. Tiếp tục?')) return; setForm((current) => ({ ...current, kind, slug: kind === 'ARTICLE' ? (current.slug || slugify(current.title)) : '', mainProductId: kind === 'ARTICLE' ? null : current.mainProductId, relatedPostIds: [] })); }} className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold"><option value="ARTICLE">Bài viết / kiến thức</option><option value="PRODUCT_INTRO">Bài giới thiệu sản phẩm</option></select>}</div></div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">Tiêu đề <span className="text-red-600">*</span></label><input required maxLength={240} value={form.title} onChange={(event) => { const title = event.target.value; setForm((current) => ({ ...current, title, ...(!slugManuallyEdited && current.kind === 'ARTICLE' ? { slug: slugify(title) } : {}) })); }} className="mb-5 w-full rounded-md border border-slate-300 px-3 py-3 text-xl font-bold outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" placeholder="Nhập tiêu đề bài viết" />
            <label className="mb-2 block text-sm font-semibold text-slate-700">Tóm tắt</label><textarea rows={3} maxLength={500} value={form.excerpt ?? ''} onChange={(event) => set('excerpt', event.target.value)} className="mb-5 w-full rounded-md border border-slate-300 p-3 text-sm outline-none focus:border-vnx-primary" placeholder="Mô tả ngắn hiển thị trong danh sách bài viết" />
            {form.kind === 'ARTICLE' ? <div className="mb-6"><label className="mb-2 block text-sm font-semibold text-slate-700">Đường dẫn bài viết</label><div className="flex items-center rounded-md border border-slate-300 bg-slate-50"><span className="whitespace-nowrap px-3 text-sm text-slate-500">/bai-viet/</span><input value={form.slug ?? ''} onChange={(event) => { setSlugManuallyEdited(true); set('slug', slugify(event.target.value)); }} className="min-w-0 flex-1 bg-white px-3 py-2.5 text-sm outline-none" placeholder="slug-bai-viet" /><span className="px-3 text-sm text-slate-500">/</span></div></div> : <div className="mb-6 rounded-md border border-indigo-100 bg-indigo-50 p-4"><label htmlFor="post-product-search" className="mb-2 block text-sm font-semibold text-slate-800">Sản phẩm liên kết <span className="text-red-600">*</span></label>{selectedProduct && selectedProduct.id === form.mainProductId ? <div className="flex items-center gap-3 rounded-md border border-indigo-200 bg-white p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-900">{selectedProduct.name}</p><p className="mt-0.5 truncate text-xs text-slate-500">/{selectedProduct.slug}/ · {selectedProduct.status === 'PUBLISHED' ? 'Đã xuất bản' : 'Chưa xuất bản'}</p></div>{!fixedProduct && <button type="button" onClick={() => { set('mainProductId', null); setSelectedProduct(null); }} className="shrink-0 cursor-pointer rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Đổi sản phẩm</button>}</div> : <><input id="post-product-search" value={productQuery} onChange={(event) => { const query = event.target.value; setProductQuery(query); if (query.trim().length < 2) { setProductResults([]); setProductSearchState('idle'); } else setProductSearchState('loading'); }} autoComplete="off" className="h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" placeholder="Tìm theo tên, mã SKU hoặc đường dẫn sản phẩm" aria-describedby="post-product-search-help" />{productQuery.trim().length < 2 ? <p id="post-product-search-help" className="mt-2 text-xs text-slate-500">Nhập ít nhất 2 ký tự để tìm trong danh mục sản phẩm.</p> : <div id="post-product-search-help" role="status" aria-live="polite" className="mt-2 max-h-64 overflow-y-auto rounded-md border border-slate-200 bg-white">{productSearchState === 'loading' ? <p className="p-3 text-sm text-slate-500">Đang tìm sản phẩm…</p> : productSearchState === 'error' ? <p className="p-3 text-sm text-red-700">Không thể tìm sản phẩm lúc này.</p> : productSearchState === 'ready' && productResults.length === 0 ? <p className="p-3 text-sm text-slate-500">Không tìm thấy sản phẩm phù hợp.</p> : productSearchState === 'ready' ? productResults.map((item) => <button key={item.id} type="button" onClick={() => { set('mainProductId', item.id); setSelectedProduct(item); setProductQuery(''); setProductResults([]); }} className="flex w-full cursor-pointer items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5 text-left last:border-0 hover:bg-[#edf7dc]"><span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-800">{item.name}</span><span className="block truncate text-xs text-slate-500">/{item.slug}/</span></span><span className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${item.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{item.status === 'PUBLISHED' ? 'Đang bán' : 'Chưa xuất bản'}</span></button>) : null}</div>}</>}{selectedProduct && selectedProduct.id === form.mainProductId && <p className="mt-2 text-sm text-vnx-primary">URL đích: <Link href={`/${selectedProduct.slug}/`} target="_blank" className="font-semibold underline">/{selectedProduct.slug}/ ↗</Link></p>}<p className="mt-1 text-xs text-slate-600">Bài sẽ hiển thị trong trang sản phẩm, không có trang chi tiết riêng.</p></div>}
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2"><div><label className="block text-sm font-semibold text-slate-700">Nội dung <span className="text-red-600">*</span></label><p className="mt-1 text-xs text-slate-500">Có thể chèn tiêu đề, hình ảnh, liên kết, bảng và định dạng chữ từ thanh công cụ.</p></div></div>
            <PostRichEditor value={form.content} onChange={(content) => set('content', content)} />
          </div>
        </div>

        <aside className="space-y-5">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><h3 className="mb-3 font-bold text-slate-900">Ảnh đại diện</h3>{form.featuredImageKey ? <div className="relative mb-3 aspect-[16/9] overflow-hidden rounded-md bg-slate-100"><Image src={getMediaUrl(form.featuredImageKey)} alt={form.featuredImageAlt || ''} fill sizes="340px" className="object-contain" /><button type="button" onClick={() => void editFeaturedImage()} aria-label="Chỉnh sửa ảnh đại diện" title="Chỉnh sửa ảnh" className="absolute left-2 top-2 rounded-full bg-white p-2 text-slate-700 shadow hover:text-vnx-primary"><Crop size={15} /></button><button type="button" onClick={() => set('featuredImageKey', null)} aria-label="Gỡ ảnh đại diện" className="absolute right-2 top-2 rounded-full bg-white p-2 text-slate-700 shadow"><X size={15} /></button></div> : <label className="mb-3 flex aspect-[16/9] cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-vnx-primary hover:bg-[#edf7dc]">{uploading ? <Loader2 className="mb-2 animate-spin" /> : <Upload className="mb-2" />}<span className="text-sm font-semibold">Tải ảnh lên</span><span className="mt-1 text-xs">PNG, JPG, WebP · sẽ lưu thành WebP</span><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void uploadFeatured(event)} /></label>}<label className="mb-1 block text-xs font-semibold text-slate-600">Alt text</label><input value={form.featuredImageAlt ?? ''} onChange={(event) => set('featuredImageAlt', event.target.value)} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" placeholder="Mô tả ảnh" /></div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-bold text-slate-900">Danh mục <span className="text-red-600">*</span></h3><button type="button" onClick={() => { setQuickAddKind(quickAddKind === 'category' ? null : 'category'); setQuickAddName(''); setQuickAddError(''); }} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-vnx-primary hover:bg-[#e4f2cd]"><Plus size={14} /> Thêm nhanh danh mục</button></div>{quickAddKind === 'category' && <form onSubmit={(event) => void addTaxonomy(event)} className="mb-3 rounded-md border border-blue-100 bg-blue-50/60 p-3"><label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="quick-add-category">Tên danh mục</label><div className="flex gap-2"><input id="quick-add-category" autoFocus required maxLength={120} value={quickAddName} onChange={(event) => setQuickAddName(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" placeholder="Nhập tên danh mục" /><button type="submit" disabled={quickAddSaving || !quickAddName.trim()} className="h-9 rounded-md bg-vnx-primary px-3 text-xs font-semibold text-white disabled:opacity-50">{quickAddSaving ? <Loader2 size={15} className="animate-spin" /> : 'Tạo'}</button></div>{quickAddError && <p role="alert" className="mt-2 text-xs text-red-700">{quickAddError}</p>}</form>}<div className="max-h-56 space-y-2 overflow-y-auto">{options.categories.map((item) => <label key={item.id} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.categoryIds.includes(item.id)} onChange={(event) => toggleId('categoryIds', item.id, event.target.checked)} className="rounded border-slate-300 text-vnx-primary" />{item.name}</label>)}</div></div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-bold text-slate-900">Tag</h3><button type="button" onClick={() => { setQuickAddKind(quickAddKind === 'tag' ? null : 'tag'); setQuickAddName(''); setQuickAddError(''); }} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-vnx-primary hover:bg-[#e4f2cd]"><Plus size={14} /> Thêm nhanh tag</button></div>{quickAddKind === 'tag' && <form onSubmit={(event) => void addTaxonomy(event)} className="mb-3 rounded-md border border-blue-100 bg-blue-50/60 p-3"><label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="quick-add-tag">Tên tag</label><div className="flex gap-2"><input id="quick-add-tag" autoFocus required maxLength={120} value={quickAddName} onChange={(event) => setQuickAddName(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" placeholder="Nhập tên tag" /><button type="submit" disabled={quickAddSaving || !quickAddName.trim()} className="h-9 rounded-md bg-vnx-primary px-3 text-xs font-semibold text-white disabled:opacity-50">{quickAddSaving ? <Loader2 size={15} className="animate-spin" /> : 'Tạo'}</button></div>{quickAddError && <p role="alert" className="mt-2 text-xs text-red-700">{quickAddError}</p>}</form>}<div className="relative mb-3"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input aria-label="Tìm tag" value={tagQuery} onChange={(event) => setTagQuery(event.target.value)} placeholder="Tìm tag..." className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-9 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" />{tagQuery && <button type="button" onClick={() => setTagQuery('')} aria-label="Xóa tìm tag" className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={15} /></button>}</div><div className="max-h-52 space-y-2 overflow-y-auto">{filteredTags.length ? filteredTags.map((item) => <label key={item.id} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.tagIds.includes(item.id)} onChange={(event) => toggleId('tagIds', item.id, event.target.checked)} className="rounded border-slate-300 text-vnx-primary" />{item.name}</label>) : <p className="text-sm text-slate-500">{options.tags.length ? 'Không tìm thấy tag.' : 'Chưa có tag.'}</p>}</div></div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-2 flex items-center justify-between"><h3 className="font-bold text-slate-900">Bài viết liên quan</h3><span className="text-xs text-slate-500">{form.relatedPostIds.length}/6</span></div><p className="mb-3 text-xs text-slate-500">Chọn bài hướng dẫn/tư vấn sẽ hiển thị ở cuối nội dung.</p><div className="relative mb-3"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input aria-label="Tìm bài viết liên quan" value={relatedPostQuery} onChange={(event) => setRelatedPostQuery(event.target.value)} placeholder="Tìm bài viết..." className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-9 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" />{relatedPostQuery && <button type="button" onClick={() => setRelatedPostQuery('')} aria-label="Xóa tìm bài viết" className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={15} /></button>}</div><div className="max-h-64 space-y-2 overflow-y-auto">{filteredRelatedPosts.map((item) => <label key={item.id} className="flex cursor-pointer items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.relatedPostIds.includes(item.id)} disabled={!form.relatedPostIds.includes(item.id) && form.relatedPostIds.length >= 6} onChange={(event) => toggleId('relatedPostIds', item.id, event.target.checked)} className="mt-0.5 rounded border-slate-300 text-vnx-primary" /><span>{item.title}</span></label>)}{!filteredRelatedPosts.length && <p className="text-sm text-slate-500">{options.relatedArticles.length ? 'Không tìm thấy bài viết.' : 'Chưa có bài ARTICLE đã xuất bản để liên kết.'}</p>}</div></div>
        </aside>
      </section>
    </form>

    {featuredCropFile && <ImageCropDialog file={featuredCropFile} title="Chỉnh sửa ảnh đại diện" onCancel={() => setFeaturedCropFile(null)} onConfirm={async (editedFile) => { setUploading(true); try { const uploaded = await uploadStorageImage(editedFile, 'posts'); set('featuredImageKey', uploaded.objectKey); if (!form.featuredImageAlt) set('featuredImageAlt', featuredCropFile.name.replace(/\.[^.]+$/, '')); setFeaturedCropFile(null); } finally { setUploading(false); } }} />}

    {preview && <div className="fixed inset-0 z-[100] overflow-y-auto bg-slate-100"><div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 shadow-sm"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bản xem trước · {form.kind === 'ARTICLE' ? 'Bài viết' : 'Bài giới thiệu sản phẩm'}</p><p className="text-sm text-slate-600">Chưa xuất bản — chỉ bạn xem được</p></div><button type="button" onClick={() => setPreview(false)} className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-semibold"><X size={16} /> Đóng</button></div><article className="mx-auto my-8 max-w-4xl rounded-xl bg-white px-6 py-10 shadow-sm sm:px-12"><div className="mb-5 flex flex-wrap gap-2">{form.categoryIds.map((id) => options.categories.find((category) => category.id === id)).filter(Boolean).map((category) => <span key={category!.id} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{category!.name}</span>)}</div><h1 className="text-3xl font-black leading-tight text-slate-950 sm:text-4xl">{form.title || 'Tiêu đề bài viết'}</h1>{form.excerpt && <p className="mt-4 text-lg leading-8 text-slate-600">{form.excerpt}</p>}{form.featuredImageKey && <div className="relative mt-7 aspect-[16/8] overflow-hidden rounded-lg bg-slate-100"><Image src={getMediaUrl(form.featuredImageKey)} alt={form.featuredImageAlt ?? ''} fill sizes="(max-width: 768px) 100vw, 900px" className="object-contain" /></div>}<RichContent content={form.content} className="mt-8" /><div className="mt-10 flex flex-wrap gap-2 border-t border-slate-200 pt-5">{form.tagIds.map((id) => options.tags.find((tag) => tag.id === id)).filter(Boolean).map((tag) => <span key={tag!.id} className="rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600">#{tag!.name}</span>)}</div></article></div>}
  </>;
  return fixedProduct ? portalTarget ? createPortal(<div className="fixed inset-0 z-[90] overflow-y-auto bg-slate-100/95 p-3 sm:p-6"><div className="mx-auto max-w-[1500px] rounded-lg bg-white p-4 shadow-xl sm:p-6">{editor}</div></div>, portalTarget) : null : editor;
}
