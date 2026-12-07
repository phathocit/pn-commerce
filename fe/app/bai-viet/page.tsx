import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { UserRound, X } from 'lucide-react';
import { Breadcrumb } from '@/components/shared/breadcrumb';
import { ErrorRetryCard } from '@/components/shared/error-retry-card';
import { ArticleSidebar } from './article-sidebar';
import { ArticleFilters } from './article-filters';
import { getMediaUrl } from '@/lib/api/products';
import { type PostListItem, type PostPageResponse, type PostCategory, type PostTag } from '@/lib/api/posts';
import { getCachedPublicApi } from '@/lib/api/public-cache';
import { absoluteSiteUrl } from '@/lib/site-url';

const PAGE_SIZE = 12;

type Props = { searchParams: Promise<{ q?: string; category?: string; tag?: string; page?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q, category, tag, page } = await searchParams;
  const filtered = Boolean(q || category || tag || (page && Number(page) > 1));
  return {
    title: 'Bài viết công nghệ | PNTECH',
    description: 'Tin công nghệ, hướng dẫn sử dụng và tư vấn lựa chọn thiết bị từ PNTECH.',
    alternates: { canonical: absoluteSiteUrl('/bai-viet/') },
    robots: filtered ? { index: false, follow: true } : { index: true, follow: true },
  };
}

export const dynamic = 'force-dynamic';

export default async function ArticlesPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  let result: PostPageResponse<PostListItem>;
  let categories;
  let tags;
  let latest: PostListItem[] = [];
  try {
    const postQuery = new URLSearchParams();
    Object.entries({ q: params.q, category: params.category, tag: params.tag, page, limit: PAGE_SIZE }).forEach(([key, value]) => {
      if (value !== undefined && value !== '') postQuery.set(key, String(value));
    });
    const isDefaultListing = !params.q && !params.category && !params.tag && page === 1;
    const [postResponse, categoryResponse, tagResponse, recentResponse] = await Promise.all([
      getCachedPublicApi<{ data: PostPageResponse<PostListItem> }>(`/posts?${postQuery.toString()}`, params.q ? 30 : 60),
      getCachedPublicApi<{ data: PostCategory[] }>('/posts/categories', 300),
      getCachedPublicApi<{ data: PostTag[] }>('/posts/tags', 300),
      isDefaultListing ? Promise.resolve(null) : getCachedPublicApi<{ data: PostPageResponse<PostListItem> }>('/posts?page=1&limit=5', 60).catch(() => null),
    ]);
    result = postResponse.data;
    categories = categoryResponse.data;
    tags = tagResponse.data;
    latest = recentResponse?.data.items ?? result.items;
  } catch (cause) {
    return <main className="mx-auto min-h-[65vh] max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8"><Breadcrumb items={[{ label: 'Trang chủ', href: '/' }, { label: 'Bài viết' }]} /><div className="mx-auto mt-10 max-w-xl"><ErrorRetryCard title="Không tải được bài viết" message={cause instanceof Error ? cause.message : 'Máy chủ đang gặp sự cố. Vui lòng thử lại.'} backHref="/bai-viet/" backLabel="Thử tải lại" /></div></main>;
  }

  const selectedCategory = categories.find((category) => category.slug === params.category);
  const selectedTag = tags.find((tag) => tag.slug === params.tag);
  const relevantTagIds = new Set(result.items.flatMap((post) => post.tags.map(({ tag }) => tag.id)));
  const relevantTags = tags.filter((tag) => relevantTagIds.has(tag.id)).slice(0, 8);
  const makePageHref = (nextPage: number) => {
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.category) query.set('category', params.category);
    if (params.tag) query.set('tag', params.tag);
    if (nextPage > 1) query.set('page', String(nextPage));
    return `/bai-viet/${query.size ? `?${query.toString()}` : ''}`;
  };

  return (
    <main className="min-h-[70vh] bg-slate-50 pb-16">
      <div className="mx-auto max-w-[1320px] px-4 pt-5 sm:px-6 lg:px-0">
        <Breadcrumb items={[{ label: 'Trang chủ', href: '/' }, { label: 'Bài viết' }, ...(selectedCategory ? [{ label: selectedCategory.name }] : [])]} />
        <div className="mb-5 grid gap-4 py-5 sm:py-6 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,2fr)] xl:items-center">
          <header>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-700">Góc chia sẻ PNTECH</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">Bài viết công nghệ</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-5 text-slate-600">Tin tức, hướng dẫn và nội dung tư vấn thiết bị từ PNTECH.</p>
          </header>
          <ArticleFilters query={params.q} category={params.category} tag={params.tag} categories={categories} tags={tags} />
        </div>

        {params.q && <div className="mb-5 flex items-center justify-between gap-3 rounded-[2px] border border-blue-100 bg-blue-50 px-3 py-2"><p className="min-w-0 text-sm text-slate-700">Kết quả tìm kiếm cho <strong className="break-words">“{params.q}”</strong><span className="ml-2 whitespace-nowrap text-xs text-slate-500">{result.total} bài viết</span></p><Link href="/bai-viet/" aria-label="Xóa tìm kiếm và xem tất cả bài viết" title="Xóa tìm kiếm, xem tất cả bài viết" className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[2px] border border-blue-200 bg-white text-slate-600 transition hover:border-vnx-primary hover:bg-[#e4f2cd] hover:text-vnx-primary"><X className="h-4 w-4" /></Link></div>}
        {selectedTag && <p className="-mt-3 mb-5 text-sm text-slate-600">Đang lọc theo tag <strong>#{selectedTag.name}</strong></p>}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          <section className="min-w-0">
            {result.items.length === 0 ? (
              <div className="rounded-[2px] border border-slate-200 bg-white px-6 py-16 text-center"><h2 className="text-lg font-bold text-slate-900">Chưa có bài viết phù hợp</h2><p className="mt-2 text-sm text-slate-500">Thử thay đổi từ khóa, danh mục hoặc tag.</p></div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:gap-5 2xl:grid-cols-3">
                {result.items.map((post, postIndex) => {
                  const visibleTags = post.tags.slice(0, 1);
                  const remainingTags = post.tags.length - visibleTags.length;
                  return (
                    <article key={post.id} className="group overflow-hidden rounded-[6px] border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                      <Link href={`/bai-viet/${post.slug}/`} className="block h-full">
                        <div className="relative aspect-[16/9] bg-slate-100">{post.featuredImageKey && <Image src={getMediaUrl(post.featuredImageKey)} alt={post.featuredImageAlt || post.title} fill fetchPriority={postIndex === 0 ? "high" : "auto"} loading={postIndex === 0 ? "eager" : "lazy"} sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw" className="object-contain" />}</div>
                        <div className="p-3 sm:p-5">
                          <div className="flex min-h-5 flex-wrap items-center gap-1.5 sm:min-h-6 sm:gap-2">{post.categories.slice(0, 1).map(({ category }) => <span key={category.id} className="inline-flex h-5 max-w-full items-center truncate rounded-[2px] bg-blue-50 px-2 text-[11px] font-semibold leading-none text-blue-800 sm:h-6 sm:px-2.5 sm:py-1 sm:text-xs">{category.name}</span>)}{post.categories.length > 1 && <span className="inline-flex h-5 shrink-0 items-center rounded-[2px] bg-slate-100 px-1.5 text-[11px] font-semibold leading-none text-slate-600 sm:h-6 sm:px-2 sm:text-xs">+{post.categories.length - 1}</span>}</div>
                          <h2 className="mt-3 line-clamp-2 text-sm font-bold leading-5 text-slate-900 group-hover:text-vnx-primary sm:text-base sm:leading-6">{post.title}</h2>
                          {post.excerpt && <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-600 sm:line-clamp-3 sm:text-sm sm:leading-6">{post.excerpt}</p>}
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1">
                            <div className="flex min-w-0 items-center gap-1.5 text-xs">
                              {post.publishedAt && <><time dateTime={post.publishedAt} className="shrink-0 whitespace-nowrap text-slate-500">{new Date(post.publishedAt).toLocaleDateString('vi-VN')}</time><span aria-hidden="true" className="text-slate-400">·</span></>}
                              <span className="inline-flex min-w-0 items-center gap-1 text-slate-600"><UserRound className="h-3.5 w-3.5 shrink-0" /><span className="max-w-[90px] truncate sm:max-w-[140px]">{post.author?.fullName || 'Ban biên tập PNTECH'}</span></span>
                            </div>
                            {visibleTags.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-1.5">{visibleTags.map(({ tag }) => <span key={tag.id} className="max-w-[120px] truncate rounded-[2px] border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600">#{tag.name}</span>)}{remainingTags > 0 && <span className="rounded-[2px] bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-500">+{remainingTags}</span>}</div>}
                          </div>
                        </div>
                      </Link>
                    </article>
                  );
                })}
              </div>
            )}
            {result.totalPages > 1 && <nav aria-label="Phân trang bài viết" className="mt-10 flex items-center justify-center gap-3"><Link aria-disabled={page <= 1} className={`rounded-[2px] border border-slate-300 bg-white px-4 py-2 text-sm font-semibold ${page <= 1 ? 'pointer-events-none opacity-40' : 'hover:border-vnx-primary'}`} href={makePageHref(page - 1)}>Trước</Link><span className="text-sm text-slate-600">Trang {page} / {result.totalPages}</span><Link aria-disabled={page >= result.totalPages} className={`rounded-[2px] border border-slate-300 bg-white px-4 py-2 text-sm font-semibold ${page >= result.totalPages ? 'pointer-events-none opacity-40' : 'hover:border-vnx-primary'}`} href={makePageHref(page + 1)}>Tiếp</Link></nav>}
          </section>
          <ArticleSidebar categories={categories} relevantTags={relevantTags} latest={latest} activeCategory={params.category} activeTag={params.tag} />
        </div>
      </div>
    </main>
  );
}
