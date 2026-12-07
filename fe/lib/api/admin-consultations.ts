import { browserApi } from "@/lib/http/browser-api";

export type ConsultationStatus = "NEW" | "IN_PROGRESS" | "CONTACTED" | "COMPLETED" | "NOT_QUALIFIED";
export type ConsultationRequest = {
  id: string; name: string; email: string; phone: string; company: string | null;
  serviceSlug: string | null; serviceName: string; needs: string; status: ConsultationStatus;
  internalNote: string | null; emailStatus: "PENDING" | "SENT" | "FAILED"; emailError: string | null;
  emailSentAt: string | null; lastEmailAttemptAt: string | null; createdAt: string; updatedAt: string;
};
export type ConsultationList = {
  items: ConsultationRequest[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  statusCounts: Record<ConsultationStatus, number>;
};

export function getConsultationRequests(input: { page: number; q?: string; status?: string; serviceSlug?: string; dateFrom?: string; dateTo?: string }) {
  const query = new URLSearchParams({ page: String(input.page), limit: "20" });
  if (input.q) query.set("q", input.q);
  if (input.status) query.set("status", input.status);
  if (input.serviceSlug) query.set("serviceSlug", input.serviceSlug);
  if (input.dateFrom) query.set("dateFrom", input.dateFrom);
  if (input.dateTo) query.set("dateTo", input.dateTo);
  return browserApi<ConsultationList>(`/admin/consultations?${query.toString()}`, { cache: "no-store" });
}

export const getConsultationRequest = (id: string) =>
  browserApi<ConsultationRequest>(`/admin/consultations/${encodeURIComponent(id)}`, { cache: "no-store" });

export const updateConsultationRequest = (id: string, body: { status?: ConsultationStatus; internalNote?: string | null }) =>
  browserApi<ConsultationRequest>(`/admin/consultations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });

export const retryConsultationEmail = (id: string) =>
  browserApi<ConsultationRequest>(`/admin/consultations/${encodeURIComponent(id)}/retry-email`, { method: "POST" });
