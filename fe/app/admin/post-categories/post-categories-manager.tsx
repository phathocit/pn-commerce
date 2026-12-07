'use client';

import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";
import { useCallback, useEffect, useState } from 'react';
import { confirmAdminModalClose } from "@/lib/confirm-admin-modal-close";
import { Loader2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import {
  deleteAdminPostCategory,
  deleteAdminPostTag,
  getAdminPostCategories,
  getAdminPostTags,
  saveAdminPostCategory,
  saveAdminPostTag,
  type PostCategory,
  type PostTag,
} from '@/lib/api/posts';
import { AdminPageHeading, AdminPagination } from '../components/admin-list-controls';
import { AdminScrollArea } from '../components/admin-scroll-area';

type TaxonomyKind = 'categories' | 'tags';
type TaxonomyRecord = PostCategory | PostTag;

export function PostCategoriesManager() {
  const [categories, setCategories] = useState<PostCategory[]>([]);
  const [tags, setTags] = useState<PostTag[]>([]);
  const [editing, setEditing] = useState<TaxonomyRecord | null>(null);
  const [editingKind, setEditingKind] = useState<TaxonomyKind>('categories');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [recordStatus, setRecordStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [categoryQuery, setCategoryQuery] = useState('');
  const [tagQuery, setTagQuery] = useState('');
  const [categoryPage, setCategoryPage] = useState(1);
  const [tagPage, setTagPage] = useState(1);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([getAdminPostCategories(), getAdminPostTags()])
      .then(([nextCategories, nextTags]) => {
        setCategories(nextCategories);
        setTags(nextTags);
        setError('');
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Không tải được danh mục và tag.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const startEdit = (kind: TaxonomyKind, record?: TaxonomyRecord) => {
    setEditingKind(kind);
    setEditing(record ?? null);
    setIsModalOpen(true);
    setName(record?.name ?? '');
    setSlug(record?.slug ?? '');
    setSortOrder(String((record as PostCategory | undefined)?.sortOrder ?? 0));
    setRecordStatus((record?.status as 'ACTIVE' | 'INACTIVE') ?? 'ACTIVE');
    setError('');
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditing(null);
    setName('');
    setSlug('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = { name, slug, sortOrder: Number(sortOrder), status: recordStatus };
      if (editingKind === 'categories') await saveAdminPostCategory(payload, editing?.id);
      else await saveAdminPostTag(payload, editing?.id);
      closeModal();
      load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (kind: TaxonomyKind, record: TaxonomyRecord) => {
    if (!window.confirm(`Ngừng sử dụng “${record.name}”?`)) return;
    try {
      if (kind === 'categories') await deleteAdminPostCategory(record.id);
      else await deleteAdminPostTag(record.id);
      load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể ngừng sử dụng.');
    }
  };

  const filteredCategories = categories.filter((record) => `${record.name} ${record.slug}`.toLocaleLowerCase('vi').includes(categoryQuery.trim().toLocaleLowerCase('vi')));
  const filteredTags = tags.filter((record) => `${record.name} ${record.slug}`.toLocaleLowerCase('vi').includes(tagQuery.trim().toLocaleLowerCase('vi')));
  const categoryPages = Math.max(1, Math.ceil(filteredCategories.length / 10));
  const tagPages = Math.max(1, Math.ceil(filteredTags.length / 10));
  const visibleCategories = filteredCategories.slice((categoryPage - 1) * 10, categoryPage * 10);
  const visibleTags = filteredTags.slice((tagPage - 1) * 10, tagPage * 10);

  const renderTable = (kind: TaxonomyKind, records: TaxonomyRecord[]) => (
    <AdminScrollArea>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm">
          <thead className="sticky top-0 z-[1] bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Tên</th>
              <th className="px-3 py-3">Slug</th>
              {kind === 'categories' && <th className="px-3 py-3">Thứ tự</th>}
              <th className="px-3 py-3">Số bài</th>
              <th className="px-3 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? <AdminTableLoadingRows columns={kind === 'categories' ? 6 : 5} rows={5} /> : records.length ? records.map((record) => (
              <tr key={record.id} className="hover:bg-slate-50">
                <td className="px-4 py-3.5 font-semibold text-slate-900">{record.name}</td>
                <td className="max-w-32 truncate px-3 py-3.5 text-slate-500">{record.slug}</td>
                {kind === 'categories' && <td className="px-3 py-3.5">{(record as PostCategory).sortOrder}</td>}
                <td className="px-3 py-3.5">{record._count?.posts ?? 0}</td>
                <td className="px-3 py-3.5"><span className={`whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${record.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{record.status === 'ACTIVE' ? 'Đang dùng' : 'Ngừng dùng'}</span></td>
                <td className="whitespace-nowrap px-4 py-3.5 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" title={`Sửa ${record.name}`} aria-label={`Sửa ${record.name}`} onClick={() => startEdit(kind, record)} className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-vnx-primary hover:bg-[#edf7dc]"><Pencil size={15} /></button>
                    <button type="button" title={`Ngừng sử dụng ${record.name}`} aria-label={`Ngừng sử dụng ${record.name}`} onClick={() => void remove(kind, record)} className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-red-700 hover:bg-red-50"><Trash2 size={15} /></button>
                  </div>
                </td>
              </tr>
            )) : <tr><td colSpan={kind === 'categories' ? 6 : 5} className="px-4 py-10 text-center text-slate-500">Không có kết quả phù hợp.</td></tr>}
          </tbody>
        </table>
      </div>
    </AdminScrollArea>
  );

  return <div className="flex h-full min-h-0 w-full flex-col gap-4">
    <AdminPageHeading
      title="Danh mục bài viết & tag"
      description="Quản lý danh mục phân loại bài viết và tag để điều hướng nội dung."
      action={<button type="button" title="Làm mới" aria-label="Làm mới danh mục và tag" onClick={load} disabled={loading} className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} /></button>}
    />
    {error && <div role="alert" className="shrink-0 rounded-[2px] border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    <div className="relative grid min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-5 before:pointer-events-none before:absolute before:bottom-2 before:left-1/2 before:top-2 before:hidden before:w-px before:-translate-x-1/2 before:bg-slate-200 lg:grid-cols-2 lg:grid-rows-1 lg:gap-10 lg:before:block">
      <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-sm">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div><h2 className="font-bold text-slate-900">Danh mục bài viết <span className="ml-1 text-sm font-medium text-slate-500">({categories.length})</span></h2><p className="mt-0.5 text-xs text-slate-500">Nhóm nội dung hiển thị trên trang bài viết.</p></div>
          <button type="button" onClick={() => startEdit('categories')} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><Plus size={15} /> Thêm</button>
        </div>
        <div className="shrink-0 border-b border-slate-100 p-3"><input value={categoryQuery} onChange={(event) => { setCategoryQuery(event.target.value); setCategoryPage(1); }} placeholder="Tìm danh mục theo tên hoặc slug" aria-label="Tìm danh mục bài viết" className="h-9 w-full rounded-[2px] border border-slate-300 px-3 text-sm outline-none focus:border-vnx-primary" /></div>
        <div className="flex min-h-0 flex-1 flex-col">{renderTable('categories', visibleCategories)}<AdminPagination page={categoryPage} pages={categoryPages} total={filteredCategories.length} label="danh mục" onPageChange={setCategoryPage} /></div>
      </section>
      <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-sm">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div><h2 className="font-bold text-slate-900">Tag <span className="ml-1 text-sm font-medium text-slate-500">({tags.length})</span></h2><p className="mt-0.5 text-xs text-slate-500">Từ khóa bổ trợ để khám phá bài viết.</p></div>
          <button type="button" onClick={() => startEdit('tags')} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><Plus size={15} /> Thêm</button>
        </div>
        <div className="shrink-0 border-b border-slate-100 p-3"><input value={tagQuery} onChange={(event) => { setTagQuery(event.target.value); setTagPage(1); }} placeholder="Tìm tag theo tên hoặc slug" aria-label="Tìm tag" className="h-9 w-full rounded-[2px] border border-slate-300 px-3 text-sm outline-none focus:border-vnx-primary" /></div>
        <div className="flex min-h-0 flex-1 flex-col">{renderTable('tags', visibleTags)}<AdminPagination page={tagPage} pages={tagPages} total={filteredTags.length} label="tag" onPageChange={setTagPage} /></div>
      </section>
    </div>
    {isModalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"><form onSubmit={(event) => void submit(event)} className="w-full max-w-lg space-y-4 rounded-[2px] bg-white p-6 shadow-xl"><div className="flex items-center justify-between"><h2 className="text-lg font-bold">{editing ? 'Chỉnh sửa' : 'Thêm'} {editingKind === 'categories' ? 'danh mục bài viết' : 'tag'}</h2><button type="button" onClick={() => confirmAdminModalClose(closeModal)} aria-label="Đóng" className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100"><X size={19} /></button></div>{error && <p className="text-sm text-red-700">{error}</p>}<label className="block text-sm font-semibold">Tên<input required value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full rounded-[2px] border border-slate-300 px-3 py-2.5 font-normal" /></label><label className="block text-sm font-semibold">Slug<input value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="Tự tạo từ tên nếu để trống" className="mt-1 w-full rounded-[2px] border border-slate-300 px-3 py-2.5 font-normal" /></label>{editingKind === 'categories' && <label className="block text-sm font-semibold">Thứ tự hiển thị<input type="number" min="0" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} className="mt-1 w-full rounded-[2px] border border-slate-300 px-3 py-2.5 font-normal" /></label>}<label className="block text-sm font-semibold">Trạng thái<select value={recordStatus} onChange={(event) => setRecordStatus(event.target.value as 'ACTIVE' | 'INACTIVE')} className="mt-1 w-full rounded-[2px] border border-slate-300 px-3 py-2.5 font-normal"><option value="ACTIVE">Đang dùng</option><option value="INACTIVE">Ngừng dùng</option></select></label><div className="flex justify-end gap-2"><button type="button" onClick={() => confirmAdminModalClose(closeModal)} className="cursor-pointer rounded-[2px] border border-slate-300 px-4 py-2 text-sm font-semibold">Hủy</button><button disabled={saving} className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 py-2 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60">{saving && <Loader2 size={15} className="animate-spin" />}Lưu</button></div></form></div>}
  </div>;
}
