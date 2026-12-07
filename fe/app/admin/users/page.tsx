"use client";

import Link from 'next/link';
import { confirmAdminModalClose } from "@/lib/confirm-admin-modal-close";
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, RefreshCw, Search, ShieldCheck, Users, X } from 'lucide-react';
import { createAdminAccount, getAdminAccounts, getAdminCustomers, updateManagedUserStatus, type ManagedUser, type ManagedUserPage, type ManagedUserStatus } from '@/lib/api/admin-users';
import { AdminPagination, AdminPageHeading } from '../components/admin-list-controls';
import { AdminAnimatedCount } from '../components/admin-animated-count';
import { AdminTableLoadingRows } from '@/components/shared/route-skeletons';

const currency = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
const dateTime = (value?: string | null) => value ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const statusText: Record<ManagedUserStatus, string> = { ACTIVE: 'Đang hoạt động', INACTIVE: 'Ngừng hoạt động', LOCKED: 'Đã khóa' };
const statusTone: Record<ManagedUserStatus, string> = { ACTIVE: 'bg-emerald-50 text-emerald-700', INACTIVE: 'bg-slate-100 text-slate-600', LOCKED: 'bg-rose-50 text-rose-700' };

export default function AdminUsersPage() {
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<'customers' | 'admins'>(() => searchParams.get('tab') === 'admins' ? 'admins' : 'customers');
  const [result, setResult] = useState<ManagedUserPage | null>(null);
  const [page, setPage] = useState(1);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput.trim()), 450);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setResult(tab === 'customers' ? await getAdminCustomers({ page, q: query, status, fromDate: dateFrom, toDate: dateTo }) : await getAdminAccounts({ page, q: query, status })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được danh sách tài khoản.'); }
    finally { setLoading(false); }
  }, [tab, page, query, status, dateFrom, dateTo]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load, reload]);

  function switchTab(next: 'customers' | 'admins') {
    setTab(next); setPage(1); setQuery(''); setQueryInput(''); setStatus(''); setDateFrom(''); setDateTo(''); setNotice('');
    const params = new URLSearchParams(window.location.search);
    if (next === 'customers') params.delete('tab'); else params.set('tab', next);
    const query = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }
  async function changeStatus(user: ManagedUser) {
    const next: ManagedUserStatus = user.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    if (!window.confirm(`${next === 'LOCKED' ? 'Khóa' : 'Mở khóa'} tài khoản ${user.fullName}?`)) return;
    setBusy(user.id); setError(''); setNotice('');
    try { await updateManagedUserStatus(tab, user.id, next); setNotice(`Đã ${next === 'LOCKED' ? 'khóa' : 'mở khóa'} tài khoản.`); setReload((v) => v + 1); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không cập nhật được trạng thái tài khoản.'); }
    finally { setBusy(''); }
  }
  async function saveAdmin(event: FormEvent) {
    event.preventDefault(); setBusy('create'); setError(''); setNotice('');
    try { await createAdminAccount({ fullName: form.fullName, email: form.email, ...(form.phone ? { phone: form.phone } : {}), password: form.password }); setCreateOpen(false); setForm({ fullName: '', email: '', phone: '', password: '' }); setNotice('Đã tạo tài khoản Admin. Hãy gửi thông tin đăng nhập an toàn cho người dùng.'); setReload((v) => v + 1); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tạo được tài khoản Admin.'); }
    finally { setBusy(''); }
  }

  const summary = result?.meta.summary;
  return <section className="flex h-full min-h-0 w-full flex-col gap-4">
    <AdminPageHeading title="Khách hàng & tài khoản" description="Tra cứu khách hàng, theo dõi hoạt động mua sắm và quản lý quyền truy cập Admin." action={<span className="inline-flex items-center gap-2 rounded-[2px] border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800"><ShieldCheck className="h-4 w-4"/> Thao tác được ghi nhận</span>} />
    <div className="flex shrink-0 gap-2 border-b border-slate-200">
      <button onClick={() => switchTab('customers')} className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === 'customers' ? 'border-vnx-primary text-vnx-primary' : 'border-transparent text-slate-500 hover:text-slate-800'}`}><Users className="h-4 w-4"/> Khách hàng</button>
      <button onClick={() => switchTab('admins')} className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === 'admins' ? 'border-vnx-primary text-vnx-primary' : 'border-transparent text-slate-500 hover:text-slate-800'}`}><ShieldCheck className="h-4 w-4"/> Tài khoản Admin</button>
    </div>
    <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4">
      {[
        ['Tổng tài khoản', summary?.total ?? 0, 'border-blue-200 bg-blue-50 text-blue-900'],
        ['Đang hoạt động', summary?.active ?? 0, 'border-emerald-200 bg-emerald-50 text-emerald-900'],
        ['Đã khóa', summary?.locked ?? 0, 'border-rose-200 bg-rose-50 text-rose-900'],
        ['Ngừng hoạt động', summary?.inactive ?? 0, 'border-slate-300 bg-slate-100 text-slate-700'],
      ].map(([label, value, tone]) => <div key={label} className={`rounded-[2px] border p-3 ${tone}`}><p className="text-xs font-medium opacity-75">{label}</p><p className="mt-1 text-xl font-bold tabular-nums">{loading ? '—' : <AdminAnimatedCount value={Number(value)} />}</p></div>)}
    </div>
    <div className="flex shrink-0 flex-col gap-2 rounded-[2px] border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input value={queryInput} onChange={(e) => { setQueryInput(e.target.value); setPage(1); }} placeholder="Tìm theo tên, email, số điện thoại" className="h-10 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"/></label>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Mọi trạng thái</option><option value="ACTIVE">Đang hoạt động</option><option value="LOCKED">Đã khóa</option><option value="INACTIVE">Ngừng hoạt động</option></select>
        {tab === 'customers' && <><span className="whitespace-nowrap text-xs font-semibold text-slate-600">Ngày tạo khách hàng</span><label className="flex h-10 items-center gap-2 text-xs text-slate-500">Từ<input aria-label="Ngày tạo khách hàng từ" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="h-10 rounded-[2px] border border-slate-300 px-2 text-sm text-slate-800 outline-none"/></label><label className="flex h-10 items-center gap-2 text-xs text-slate-500">Đến<input aria-label="Ngày tạo khách hàng đến" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="h-10 rounded-[2px] border border-slate-300 px-2 text-sm text-slate-800 outline-none"/></label></>}
        <button type="button" onClick={() => setReload((v) => v + 1)} title="Làm mới" aria-label="Làm mới" className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 text-slate-600 hover:bg-slate-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}/></button>
        {tab === 'admins' && <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><Plus className="h-4 w-4"/> Tạo tài khoản Admin</button>}
      </div>
      <div className="flex min-h-7 items-center border-t border-slate-100 pt-2 text-sm text-slate-500" aria-live="polite">{result?.meta.total ?? 0} {tab === 'customers' ? 'khách hàng' : 'tài khoản'} phù hợp</div>
    </div>
    {error && <p role="alert" className="shrink-0 rounded-[2px] border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
    {notice && <p role="status" className="shrink-0 rounded-[2px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
    <div className="min-h-0 flex-1 overflow-auto rounded-[2px] border border-slate-200 bg-white">
      <table className="w-full min-w-[980px] border-collapse text-left text-sm"><thead className="sticky top-0 z-[1] bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Tài khoản</th><th className="px-4 py-3">Liên hệ</th>{tab === 'customers' && <><th className="px-4 py-3">Đơn hàng</th><th className="px-4 py-3">Giá trị đơn</th></>}<th className="px-4 py-3">Đăng nhập gần nhất</th><th className="px-4 py-3">Ngày tạo</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Thao tác</th></tr></thead>
      <tbody className="divide-y divide-slate-100">{result?.data.map((user) => <tr key={user.id} className="hover:bg-[#edf7dc]/30"><td className="px-4 py-3"><div className="font-semibold text-slate-900">{tab === 'customers' ? <Link href={`/admin/users/customers/${user.id}`} className="text-vnx-primary hover:underline">{user.fullName}</Link> : user.fullName}</div><div className="mt-1 text-xs text-slate-500">{user.email}</div>{tab === 'customers' && <div className="mt-1 flex gap-1">{user.loginMethods?.map((method) => <span key={method} className="rounded-[2px] bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{method === 'GOOGLE' ? 'Google' : 'Email & mật khẩu'}</span>)}</div>}</td><td className="px-4 py-3 text-slate-700">{user.phone || '—'}</td>{tab === 'customers' && <><td className="px-4 py-3 font-medium">{user._count?.orders ?? 0}</td><td className="px-4 py-3 font-medium">{currency(user.totalSpent ?? 0)}</td></>}<td className="px-4 py-3 text-slate-600">{dateTime(user.lastLoginAt)}</td><td className="px-4 py-3 text-slate-600">{dateTime(user.createdAt)}</td><td className="px-4 py-3"><span className={`rounded-[2px] px-2 py-1 text-xs font-semibold ${statusTone[user.status]}`}>{statusText[user.status]}</span></td><td className="px-4 py-3"><button disabled={busy === user.id} onClick={() => void changeStatus(user)} className="cursor-pointer rounded-[2px] border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-vnx-primary hover:text-vnx-primary disabled:opacity-50">{user.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa'}</button></td></tr>)}
      {!loading && !result?.data.length && <tr><td colSpan={tab === 'customers' ? 8 : 6} className="px-4 py-12 text-center text-sm text-slate-500">Không tìm thấy tài khoản phù hợp.</td></tr>}
      {loading && <AdminTableLoadingRows columns={tab === 'customers' ? 8 : 6} rows={5} />}</tbody></table>
    </div>
    {result && <AdminPagination page={page} pages={Math.max(1, result.meta.totalPages)} total={result.meta.total} label={tab === 'customers' ? 'khách hàng' : 'tài khoản Admin'} onPageChange={setPage}/>}
    {createOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"><form onSubmit={(e) => void saveAdmin(e)} className="w-full max-w-lg rounded-[2px] bg-white p-5 shadow-xl"><div className="flex items-start justify-between"><div><h2 className="text-lg font-bold">Tạo tài khoản Admin</h2><p className="mt-1 text-sm text-slate-500">Tài khoản sẽ có toàn quyền quản trị hệ thống.</p></div><button type="button" onClick={() => confirmAdminModalClose(() => setCreateOpen(false))} aria-label="Đóng" className="cursor-pointer rounded-[2px] p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium">Họ tên<input required minLength={2} maxLength={100} value={form.fullName} onChange={(e) => setForm({...form, fullName:e.target.value})} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary"/></label><label className="text-sm font-medium">Email<input required type="email" value={form.email} onChange={(e) => setForm({...form, email:e.target.value})} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary"/></label><label className="text-sm font-medium">Số điện thoại<input value={form.phone} onChange={(e) => setForm({...form, phone:e.target.value})} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary"/></label><label className="text-sm font-medium">Mật khẩu tạm<input required minLength={8} maxLength={128} type="password" value={form.password} onChange={(e) => setForm({...form, password:e.target.value})} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary"/><span className="mt-1 block text-xs font-normal text-slate-500">Tối thiểu 8 ký tự; gửi thông tin đăng nhập qua kênh an toàn.</span></label></div>{error && <p className="mt-3 text-sm text-rose-700">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => confirmAdminModalClose(() => setCreateOpen(false))} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm">Đóng</button><button disabled={busy === 'create'} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white disabled:opacity-50"><KeyRound className="h-4 w-4"/>{busy === 'create' ? 'Đang tạo…' : 'Tạo tài khoản'}</button></div></form></div>}
  </section>;
}
