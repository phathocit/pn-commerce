import type { JSONContent } from '@tiptap/core';
import { apiFetch } from './client';
import { browserApi } from '../http/browser-api';

export type PostKind = 'ARTICLE' | 'PRODUCT_INTRO';
export type PostStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type PostCategory = { id: string; name: string; slug: string; sortOrder: number; status: string; _count?: { posts: number } };
export type PostTag = { id: string; name: string; slug: string; status: string; _count?: { posts: number } };
export type PostOption = { id: string; title: string; slug?: string | null; kind: PostKind; excerpt?: string | null; featuredImageKey?: string | null; status?: PostStatus; linkedProductId?: string | null };
export type PostAuthor = { id: string; fullName: string; avatarStorageKey?: string | null };
export type PostListItem = {
  id: string;
  title: string;
  slug: string | null;
  excerpt: string | null;
  featuredImageKey: string | null;
  featuredImageAlt: string | null;
  publishedAt: string | null;
  author: Pick<PostAuthor, 'id' | 'fullName'> | null;
  categories: { category: Pick<PostCategory, 'id' | 'name'> }[];
  tags: { tag: Pick<PostTag, 'id' | 'name'> }[];
};

export type PostRecord = {
  id: string;
  title: string;
  slug: string | null;
  kind: PostKind;
  excerpt: string | null;
  content: JSONContent | null;
  featuredImageKey: string | null;
  featuredImageAlt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  status: PostStatus;
  publishedAt: string | null;
  updatedAt: string;
  author?: PostAuthor | null;
  categories: { category: PostCategory }[];
  tags: { tag: PostTag }[];
  relatedFrom: { relatedPost: PostOption }[];
  productForIntro?: { id: string; name: string; slug: string; status: string } | null;
  productIntroLinks?: { product: { id: string; name: string; slug: string; status: string } }[];
};

export type PostPayload = {
  kind: PostKind;
  title: string;
  slug: string | null;
  excerpt: string | null;
  content: JSONContent | null;
  featuredImageKey: string | null;
  featuredImageAlt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  status: PostStatus;
  authorId: string | null;
  categoryIds: string[];
  tagIds: string[];
  relatedPostIds: string[];
  mainProductId: string | null;
};

export type PostOptions = {
  categories: PostCategory[];
  tags: PostTag[];
  relatedArticles: PostOption[];
  productIntroPosts: PostOption[];
  authors: Pick<PostAuthor, 'id' | 'fullName'>[];
};

export type PostPageResponse<TPost = PostRecord> = {
  items: TPost[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  categoryTotal?: number;
  categoryFacets?: { id: string; name: string; count: number }[];
  kindTotal?: number;
  kindFacets?: { value: PostKind; count: number }[];
  statusTotal?: number;
  statusFacets?: { value: PostStatus; count: number }[];
};

type ApiEnvelope<T> = { data: T };

async function publicApi<T>(path: string): Promise<T> {
  const response = await apiFetch<ApiEnvelope<T>>(path, { cache: 'no-store', revalidate: 0 });
  return response.data;
}

export function getPublicPosts(params: { q?: string; category?: string; tag?: string; page?: number; limit?: number } = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== '') query.set(key, String(value)); });
  return publicApi<PostPageResponse<PostListItem>>(`/posts?${query.toString()}`);
}

/** Homepage feed is cached briefly to keep the home render fast without stale content for long. */
export async function getHomePublicPosts() {
  const response = await apiFetch<ApiEnvelope<PostPageResponse<PostListItem>>>('/posts?page=1&limit=5', { revalidate: 300 });
  return response.data;
}

export async function getHomePublicPostCategories() {
  const response = await apiFetch<ApiEnvelope<PostCategory[]>>('/posts/categories', { revalidate: 300 });
  return response.data;
}

export function getPublicPostCategories() {
  return publicApi<PostCategory[]>('/posts/categories');
}

export function getPublicPostTags() {
  return publicApi<PostTag[]>('/posts/tags');
}

export function getPublicArticle(slug: string) {
  return publicApi<PostRecord>(`/posts/${encodeURIComponent(slug)}`);
}

export const getAdminPosts = (query = '') => browserApi<PostPageResponse>(`/admin/posts${query ? `?${query}` : ''}`);
export const getAdminPost = (id: string) => browserApi<PostRecord>(`/admin/posts/${encodeURIComponent(id)}`);
export const getPostOptions = () => browserApi<PostOptions>('/admin/posts/options');
export const searchAdminPostProducts = (query: string) => browserApi<{ id: string; name: string; slug: string; status: string }[]>(`/admin/posts/product-options?q=${encodeURIComponent(query)}`);
export const saveAdminPost = (payload: PostPayload, id?: string) => browserApi<PostRecord>(id ? `/admin/posts/${encodeURIComponent(id)}` : '/admin/posts', { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
export const deleteAdminPost = (id: string) => browserApi<{ id: string }>(`/admin/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const linkProductMainPost = (productId: string, postId: string | null) => browserApi(`/admin/catalog/products/${encodeURIComponent(productId)}/main-post`, { method: 'PUT', body: JSON.stringify({ postId }) });
export const linkProductIntroPosts = (productId: string, postIds: string[]) => browserApi<{ mainPost: PostOption | null; introPosts: PostOption[] }>(`/admin/catalog/products/${encodeURIComponent(productId)}/intro-posts`, { method: 'PUT', body: JSON.stringify({ postIds }) });

export const getAdminPostCategories = () => browserApi<PostCategory[]>('/admin/post-categories');
export const saveAdminPostCategory = (data: Partial<PostCategory> & { name: string }, id?: string) => browserApi<PostCategory>(id ? `/admin/post-categories/${id}` : '/admin/post-categories', { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) });
export const deleteAdminPostCategory = (id: string) => browserApi(`/admin/post-categories/${id}`, { method: 'DELETE' });
export const getAdminPostTags = () => browserApi<PostTag[]>('/admin/post-tags');
export const saveAdminPostTag = (data: Partial<PostTag> & { name: string }, id?: string) => browserApi<PostTag>(id ? `/admin/post-tags/${id}` : '/admin/post-tags', { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) });
export const deleteAdminPostTag = (id: string) => browserApi(`/admin/post-tags/${id}`, { method: 'DELETE' });
