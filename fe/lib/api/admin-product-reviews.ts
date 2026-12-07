import { browserApi } from '@/lib/http/browser-api';

export type AdminProductReview = {
  id: string;
  rating: number;
  content: string | null;
  images: Array<{ key: string; url: string }>;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
  product: { id: string; name: string; slug: string };
  user: { id: string; fullName: string; email: string } | null;
  orderItem: { order: { orderCode: string; receiverName: string; receiverEmail: string } } | null;
};
export type AdminProductReviewPage = {
  data: AdminProductReview[];
  meta: { page: number; limit: number; total: number; totalPages: number; productSummaries?: Record<string, { averageRating: number; total: number; lowRatingCount: number }> };
};

export function getAdminProductReviews(params: { page?: number; q?: string; rating?: string; visibility?: string; fromDate?: string; toDate?: string; reviewId?: string }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value));
  return browserApi<AdminProductReviewPage>(`/admin/product-reviews?${query}`, { cache: 'no-store', preserveMeta: true });
}

export function setAdminProductReviewVisibility(id: string, isVisible: boolean) {
  return browserApi<AdminProductReview>(`/admin/product-reviews/${encodeURIComponent(id)}/visibility`, {
    method: 'PATCH', body: JSON.stringify({ isVisible }), cache: 'no-store',
  });
}
