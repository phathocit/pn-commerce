import { browserApi } from '@/lib/http/browser-api';

export type ManagedUserStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED';
export type ManagedUser = {
  id: string; fullName: string; email: string; phone: string | null; avatar: string | null; status: ManagedUserStatus;
  emailVerifiedAt: string | null; lastLoginAt: string | null; createdAt: string; updatedAt: string;
  _count?: { orders: number }; orders?: Array<{ id: string; orderCode: string; status: string; totalAmount: string | number; createdAt: string }>;
  totalSpent?: number; loginMethods?: string[];
};
export type ManagedUserPage = { data: ManagedUser[]; meta: { page: number; limit: number; total: number; totalPages: number; summary: { total: number; active: number; inactive: number; locked: number } } };
export type ManagedCustomer = Omit<ManagedUser, 'orders'> & {
  hasPassword: boolean;
  addresses: Array<{ id: string; label: string; receiverName: string; receiverPhone: string; provinceName: string; wardName: string; addressDetail: string; isDefault: boolean }>;
  identities: Array<{ provider: string; providerEmail: string | null; createdAt: string }>;
  orders: Array<{ id: string; orderCode: string; status: string; subtotal: string | number; totalAmount: string | number; createdAt: string; payment: { method: string; status: string } | null; shipment: { provider: string; status: string; externalId: string | null } | null; _count: { items: number } }>;
  orderSummary: { count: number; totalSpent: number };
};

const queryString = (params: { page?: number; q?: string; status?: string; fromDate?: string; toDate?: string }) => {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.q) query.set('q', params.q);
  if (params.status) query.set('status', params.status);
  if (params.fromDate) query.set('fromDate', params.fromDate);
  if (params.toDate) query.set('toDate', params.toDate);
  return query.toString();
};
export const getAdminCustomers = (params: { page?: number; q?: string; status?: string; fromDate?: string; toDate?: string } = {}) => browserApi<ManagedUserPage>(`/admin/users/customers?${queryString(params)}`, { cache: 'no-store', preserveMeta: true });
export const getAdminAccounts = (params: { page?: number; q?: string; status?: string } = {}) => browserApi<ManagedUserPage>(`/admin/users/admins?${queryString(params)}`, { cache: 'no-store', preserveMeta: true });
export const getAdminCustomer = (id: string) => browserApi<ManagedCustomer>(`/admin/users/customers/${encodeURIComponent(id)}`, { cache: 'no-store' });
export const createAdminAccount = (body: { fullName: string; email: string; phone?: string; password: string }) => browserApi<ManagedUser>('/admin/users/admins', { method: 'POST', body: JSON.stringify(body), cache: 'no-store' });
export const updateManagedUserStatus = (kind: 'customers' | 'admins', id: string, status: ManagedUserStatus) => browserApi<ManagedUser>(`/admin/users/${kind}/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }), cache: 'no-store' });
