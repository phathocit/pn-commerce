'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, FileText, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { getPostOptions, linkProductIntroPosts, type PostOption } from '@/lib/api/posts';
import { PostEditorForm } from './post-editor-form';
import type { PostRecord } from '@/lib/api/posts';

type IntroPost = { id: string; title: string; kind: string; status?: string; slug?: string | null };

export function ProductIntroPostsField({ productId, productName, productSlug, productStatus, initialPosts }: { productId: string; productName: string; productSlug: string; productStatus: string; initialPosts: IntroPost[] }) {
  const [options, setOptions] = useState<PostOption[]>([]);
  const [posts, setPosts] = useState<IntroPost[]>(initialPosts);
  const [savedIds, setSavedIds] = useState(initialPosts.map(({ id }) => id));
  const [addId, setAddId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const linkedProduct = useMemo(() => ({ id: productId, name: productName, slug: productSlug, status: productStatus }), [productId, productName, productSlug, productStatus]);

  useEffect(() => { getPostOptions().then((result) => setOptions(result.productIntroPosts)).catch((cause) => setError(cause instanceof Error ? cause.message : 'Không tải được danh sách bài giới thiệu.')); }, []);

  const move = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= posts.length) return;
    setPosts((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const add = () => {
    const post = options.find((item) => item.id === addId);
    if (!post) return;
    setPosts((current) => [...current, post]);
    setAddId('');
  };

  const save = async () => {
    const postIds = posts.map(({ id }) => id);
    if (postIds.length === savedIds.length && postIds.every((id, index) => id === savedIds[index])) return;
    if ([...initialPosts, ...posts].some((post) => post.status === 'PUBLISHED') && !window.confirm('Thay đổi này sẽ cập nhật các bài giới thiệu công khai trên trang sản phẩm. Bạn muốn tiếp tục?')) return;
    setBusy(true); setError('');
    try {
      const result = await linkProductIntroPosts(productId, postIds);
      setPosts(result.introPosts);
      setSavedIds(result.introPosts.map(({ id }) => id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể lưu danh sách bài giới thiệu.');
    } finally { setBusy(false); }
  };

  const available = options.filter((post) => !posts.some(({ id }) => id === post.id) && (!post.linkedProductId || post.linkedProductId === productId));

  return <section className="space-y-4 rounded-lg border border-indigo-200 bg-indigo-50/60 p-5">
    <div className="flex items-start gap-3"><span className="rounded-lg bg-indigo-100 p-2 text-indigo-700"><FileText size={19} /></span><div><h3 className="font-bold text-slate-900">Bài giới thiệu sản phẩm</h3><p className="mt-1 text-sm text-slate-600">Bài đầu tiên là bài chính. Các bài còn lại hiển thị thu gọn bên dưới nội dung sản phẩm tại <span className="font-medium">/{productSlug}/#bai-viet</span>.</p></div></div>

    <button type="button" onClick={() => setCreating(true)} className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-md bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><Plus size={16} /> Tạo bài giới thiệu</button>

    <div className="flex flex-col gap-2 sm:flex-row">
      <select disabled={busy || available.length === 0} value={addId} onChange={(event) => setAddId(event.target.value)} className="min-h-10 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm">
        <option value="">{available.length ? 'Chọn bài giới thiệu để thêm' : 'Không còn bài phù hợp để thêm'}</option>
        {available.map((post) => <option key={post.id} value={post.id}>{post.title} · {post.status === 'PUBLISHED' ? 'Đã xuất bản' : 'Bản nháp'}</option>)}
      </select>
      <button type="button" disabled={!addId || busy} onClick={add} className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-indigo-200 bg-white px-4 text-sm font-semibold text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={16} /> Thêm bài</button>
    </div>

    {posts.length > 0 ? <ol className="divide-y divide-indigo-100 rounded-md border border-indigo-100 bg-white">
      {posts.map((post, index) => <li key={post.id} className="flex items-center gap-2 p-3">
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-800">{post.title}</span><span className="mt-1 block text-xs text-slate-500">{index === 0 ? 'Bài chính' : `Bài ${index + 1}`} · {post.status === 'PUBLISHED' ? 'Đã xuất bản' : post.status === 'ARCHIVED' ? 'Đã lưu trữ' : 'Bản nháp'}</span></span>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label="Đưa bài lên trước" title="Đưa lên trước" disabled={index === 0 || busy} onClick={() => move(index, -1)} className="grid h-8 w-8 cursor-pointer place-items-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ArrowUp size={15} /></button>
          <button type="button" aria-label="Đưa bài xuống sau" title="Đưa xuống sau" disabled={index === posts.length - 1 || busy} onClick={() => move(index, 1)} className="grid h-8 w-8 cursor-pointer place-items-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ArrowDown size={15} /></button>
          <button type="button" aria-label="Gỡ bài giới thiệu" title="Gỡ bài" disabled={busy} onClick={() => setPosts((current) => current.filter(({ id }) => id !== post.id))} className="grid h-8 w-8 cursor-pointer place-items-center rounded border border-red-100 text-red-600 hover:bg-red-50 disabled:opacity-40"><Trash2 size={15} /></button>
        </div>
      </li>)}
    </ol> : <p className="rounded-md border border-dashed border-indigo-200 bg-white/70 p-4 text-sm text-slate-600">Chưa có bài giới thiệu nào được gắn.</p>}

    <div className="flex flex-wrap items-center justify-between gap-3">
      {posts[0] && <Link href={`/${productSlug}/`} target="_blank" className="text-sm font-semibold text-vnx-primary hover:underline">Xem trang sản phẩm ↗</Link>}
      <button type="button" disabled={busy} onClick={() => void save()} className="ml-auto inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save size={16} />} Lưu danh sách</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {creating && <PostEditorForm fixedProduct={linkedProduct} onCancel={() => setCreating(false)} onSaved={(post: PostRecord) => { const created: IntroPost = { id: post.id, title: post.title, kind: post.kind, status: post.status, slug: post.slug }; setPosts((current) => [...current, created]); setSavedIds((current) => [...current, created.id]); setCreating(false); }} />}
  </section>;
}
