"use client";

import Link from 'next/link';
import { AdminPageSkeleton } from '@/components/shared/route-skeletons';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BadgeCheck, MapPin, ShieldBan, ShoppingBag } from 'lucide-react';
import { getAdminCustomer, updateManagedUserStatus, type ManagedCustomer, type ManagedUserStatus } from '@/lib/api/admin-users';

const currency = (value: string | number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(value));
const dateTime = (value?: string | null) => value ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const statusLabel: Record<string, string> = { PENDING: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', SHIPPING: 'Đang giao', COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy' };
const paymentLabel: Record<string, string> = { COD: 'Thanh toán khi nhận hàng', VNPAY: 'VNPay' };

export default function AdminCustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const [customer, setCustomer] = useState<ManagedCustomer | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => { setLoading(true); setError(''); try { setCustomer(await getAdminCustomer(params.id)); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được hồ sơ khách hàng.'); } finally { setLoading(false); } }, [params.id]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  async function toggleStatus() {
    if (!customer) return;
    const status: ManagedUserStatus = customer.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    if (!window.confirm(`${status === 'LOCKED' ? 'Khóa' : 'Mở khóa'} tài khoản ${customer.fullName}?`)) return;
    setBusy(true); setError(''); setNotice('');
    try { const updated = await updateManagedUserStatus('customers', customer.id, status); setCustomer((current) => current ? { ...current, status: updated.status } : current); setNotice('Đã cập nhật trạng thái tài khoản.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không cập nhật được trạng thái.'); }
    finally { setBusy(false); }
  }
  if (loading) return <AdminPageSkeleton kind="detail" />;
  if (!customer) return <section className="flex h-full flex-col gap-4"><Link href="/admin/users" className="inline-flex items-center gap-2 text-sm font-semibold text-vnx-primary"><ArrowLeft className="h-4 w-4"/>Trở lại danh sách</Link><p role="alert" className="rounded-[2px] border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error || 'Không tìm thấy khách hàng.'}</p></section>;
  return <section className="flex h-full min-h-0 w-full flex-col gap-4 overflow-auto">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><Link href="/admin/users" className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-vnx-primary"><ArrowLeft className="h-3.5 w-3.5"/>Khách hàng & tài khoản</Link><h1 className="text-xl font-bold">{customer.fullName}</h1><p className="mt-1 text-sm text-slate-500">Hồ sơ khách hàng · Tạo lúc {dateTime(customer.createdAt)}</p></div><button onClick={() => void toggleStatus()} disabled={busy} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] border border-slate-300 px-3 text-sm font-semibold hover:border-vnx-primary hover:text-vnx-primary disabled:opacity-50"><ShieldBan className="h-4 w-4"/>{customer.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}</button></div>
    {error && <p role="alert" className="rounded-[2px] border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}{notice && <p role="status" className="rounded-[2px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
    <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">{[['Đơn hàng', customer.orderSummary.count], ['Tổng giá trị đơn', currency(customer.orderSummary.totalSpent)], ['Đăng nhập gần nhất', dateTime(customer.lastLoginAt)], ['Trạng thái', customer.status === 'ACTIVE' ? 'Đang hoạt động' : customer.status === 'LOCKED' ? 'Đã khóa' : 'Ngừng hoạt động']].map(([label, value]) => <div key={label} className="rounded-[2px] border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 break-words text-base font-bold text-slate-900">{value}</p></div>)}</div>
    <div className="grid min-h-0 gap-4 xl:grid-cols-5">
      <div className="flex flex-col gap-4 xl:col-span-2">
        <section className="rounded-[2px] border border-slate-200 bg-white p-4"><h2 className="font-bold">Thông tin tài khoản</h2><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-xs text-slate-500">Email</dt><dd className="mt-1 break-all font-medium">{customer.email}</dd></div><div><dt className="text-xs text-slate-500">Số điện thoại</dt><dd className="mt-1 font-medium">{customer.phone || 'Chưa cập nhật'}</dd></div><div><dt className="text-xs text-slate-500">Xác minh email</dt><dd className="mt-1 inline-flex items-center gap-1 font-medium">{customer.emailVerifiedAt ? <><BadgeCheck className="h-4 w-4 text-emerald-600"/>Đã xác minh</> : 'Chưa xác minh'}</dd></div><div><dt className="text-xs text-slate-500">Ngày cập nhật</dt><dd className="mt-1 font-medium">{dateTime(customer.updatedAt)}</dd></div></dl><div className="mt-4 border-t border-slate-100 pt-3"><p className="text-xs font-semibold text-slate-500">Phương thức đăng nhập</p><div className="mt-2 flex flex-wrap gap-2">{customer.hasPassword && <span className="rounded-[2px] bg-slate-100 px-2 py-1 text-xs text-slate-600">Email & mật khẩu</span>}{customer.identities.map((identity) => <span key={identity.provider} className="rounded-[2px] bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">{identity.provider}{identity.providerEmail ? ` · ${identity.providerEmail}` : ''}</span>)}</div></div></section>
        <section className="rounded-[2px] border border-slate-200 bg-white p-4"><div className="flex items-center justify-between"><h2 className="font-bold">Sổ địa chỉ</h2><span className="text-xs text-slate-500">{customer.addresses.length} địa chỉ</span></div><div className="mt-3 space-y-3">{customer.addresses.map((address) => <div key={address.id} className="rounded-[2px] border border-slate-100 bg-slate-50 p-3"><div className="flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4 text-vnx-primary"/>{address.label}{address.isDefault && <span className="rounded-[2px] bg-blue-100 px-1.5 py-0.5 text-xs text-blue-700">Mặc định</span>}</div><p className="mt-2 text-sm">{address.receiverName} · {address.receiverPhone}</p><p className="mt-1 text-xs leading-5 text-slate-600">{address.addressDetail}, {address.wardName}, {address.provinceName}</p></div>)}{!customer.addresses.length && <p className="py-3 text-sm text-slate-500">Khách hàng chưa lưu địa chỉ.</p>}</div></section>
      </div>
      <section className="min-h-0 rounded-[2px] border border-slate-200 bg-white xl:col-span-3"><div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><h2 className="font-bold">Lịch sử đơn hàng</h2><p className="mt-1 text-xs text-slate-500">30 đơn gần nhất · Tổng cộng {customer.orderSummary.count}</p></div><ShoppingBag className="h-5 w-5 text-slate-400"/></div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Mã đơn</th><th className="px-4 py-3">Ngày đặt</th><th className="px-4 py-3">Thanh toán</th><th className="px-4 py-3">Sản phẩm</th><th className="px-4 py-3">Tổng tiền</th><th className="px-4 py-3">Trạng thái</th></tr></thead><tbody className="divide-y divide-slate-100">{customer.orders.map((order) => <tr key={order.id}><td className="px-4 py-3"><Link href={`/admin/orders/${order.id}`} className="font-semibold text-vnx-primary hover:underline">{order.orderCode}</Link></td><td className="px-4 py-3 text-slate-600">{dateTime(order.createdAt)}</td><td className="px-4 py-3">{paymentLabel[order.payment?.method ?? ''] ?? order.payment?.method ?? '—'}</td><td className="px-4 py-3">{order._count.items}</td><td className="px-4 py-3 font-semibold">{currency(order.totalAmount)}</td><td className="px-4 py-3"><span className="rounded-[2px] bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">{statusLabel[order.status] ?? order.status}</span></td></tr>)}{!customer.orders.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">Khách hàng chưa có đơn hàng.</td></tr>}</tbody></table></div><div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Đang hiển thị tối đa 30 đơn gần nhất.</div></section>
    </div>
  </section>;
}
