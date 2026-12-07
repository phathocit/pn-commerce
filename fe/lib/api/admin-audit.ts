import { browserApi } from '@/lib/http/browser-api';

export type AdminAuditEntry = {
  id: string; action: string; resourceType: string; resourceId: string | null;
  before: unknown; after: unknown; ip: string | null; createdAt: string;
  user: { id: string; fullName: string; email: string } | null;
};
export type AdminAuditResponse = { data: AdminAuditEntry[]; meta: { page: number; limit: number; total: number; totalPages: number; actions: Array<{ action: string; count: number }> } };
export function getAdminAuditLogs(params: { page?: number; q?: string; action?: string; resourceType?: string; fromDate?: string; toDate?: string } = {}) {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.q) query.set('q', params.q);
  if (params.action) query.set('action', params.action);
  if (params.resourceType) query.set('resourceType', params.resourceType);
  if (params.fromDate) query.set('fromDate', params.fromDate);
  if (params.toDate) query.set('toDate', params.toDate);
  return browserApi<AdminAuditResponse>(`/admin/audit-logs?${query.toString()}`, { cache: 'no-store', preserveMeta: true });
}
