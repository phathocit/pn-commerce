import { browserApi } from "@/lib/http/browser-api";

export type AdminDashboardSummary = {
  range: { from: string; to: string };
  metrics: {
    paidRevenue: number; previousRevenue: number; paidOrderCount: number; averageOrderValue: number;
    orderCount: number; previousOrderCount: number; paidOrderRate: number;
    pendingOrders: number; paymentChecks: number; shipmentIssues: number; emailFailures: number;
    lowStockCount: number; lowStockThreshold: number; openConversations: number; consultationRequestsNew: number; lowRatingReviews: number;
  };
  dailyRevenue: Array<{ date: string; revenue: number }>;
  dailyOrders: Array<{ date: string; count: number }>;
  orderStatusCounts: Record<string, number>;
  paymentMethodCounts: Record<string, number>;
  lowStock: Array<{ variantId: string; productName: string; sku: string | null; available: number }>;
  recentOrders: Array<{
    id: string; orderCode: string; receiverName: string; totalAmount: string | number;
    status: string; createdAt: string;
    payment: { method: string; status: string } | null;
    shipment: { provider: string; status: string } | null;
  }>;
  recentConsultations: Array<{ id: string; name: string; serviceName: string; status: string; emailStatus: string; createdAt: string }>;
  topProducts: Array<{ productId: string; productName: string; slug: string; quantity: number; revenue: number }>;
  needsAttentionOrders: Array<{
    id: string; orderCode: string; receiverName: string; status: string; createdAt: string;
    issue: "ORDER_PENDING" | "PAYMENT_FAILED" | "PAYMENT_PENDING" | "SHIPMENT_STALE";
    issueAt: string;
    payment: { method: string; status: string; createdAt: string } | null;
    shipment: { provider: string; status: string; lastSyncedAt: string | null; createdAt: string } | null;
  }>;
  needsAttentionCount: number;
  generatedAt: string;
};

export const getAdminDashboardSummary = (from: string, to: string) =>
  browserApi<AdminDashboardSummary>(`/admin/dashboard/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { cache: "no-store" });
