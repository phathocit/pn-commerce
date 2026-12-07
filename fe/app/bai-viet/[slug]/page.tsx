import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { UserRound } from 'lucide-react';
import { notFound } from 'next/navigation';
import { ArticleSidebar } from '../article-sidebar';
import { Breadcrumb } from '@/components/shared/breadcrumb';
import { ErrorRetryCard } from '@/components/shared/error-retry-card';
import { ApiError } from '@/lib/api/client';
import { getMediaUrl } from '@/lib/api/products';
import { type PostRecord, type PostListItem, type PostPageResponse, type PostCategory } from '@/lib/api/posts';
import { getCachedPublicApi } from '@/lib/api/public-cache';
import { RichContent } from '@/features/posts/components/rich-content';
import { absoluteSiteUrl, SITE_ORIGIN } from '@/lib/site-url';

const SITE_URL = SITE_ORIGIN;
type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const response = await getCachedPublicApi<{ data: PostRecord }>(`/posts/${encodeURIComponent(slug)}`, 300);
    const post = response.data;
    const title = post.seoTitle?.trim() || `${post.title} | PNTECH`;
    const description = post.seoDescription?.trim() || post.excerpt || `Đọc ${post.title} trên PNTECH.`;
    const canonical = absoluteSiteUrl(`/bai-viet/${post.slug}/`);
    const image = post.featuredImageKey ? getMediaUrl(post.featuredImageKey) : undefined;
    return {
      title,
      description,
      alternates: { canonical },
      openGraph: { type: 'article', title, description, url: canonical, publishedTime: post.publishedAt ?? undefined, ...(image ? { images: [{ url: image, alt: post.featuredImageAlt || post.title }] } : {}) },
      twitter: { card: 'summary_large_image', title, description, ...(image ? { images: [image] } : {}) },
      robots: { index: true, follow: true },
    };
  } catch {
    return { title: 'Không tìm thấy bài viết | PNTECH', robots: { index: false, follow: false } };
  }
}

export default async function ArticleDetailPage({ params }: Props) {
  const { slug } = await params;
  let post;
  try {
    const response = await getCachedPublicApi<{ data: PostRecord }>(`/posts/${encodeURIComponent(slug)}`, 300);
    post = response.data;
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 404) notFound();
    return <main className="mx-auto min-h-[65vh] max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8"><Breadcrumb items={[{ label: 'Trang chủ', href: '/' }, { label: 'Bài viết', href: '/bai-viet/' }, { label: 'Không thể tải bài' }]} /><div className="mx-auto mt-10 max-w-xl"><ErrorRetryCard title="Lỗi kết nối máy chủ" message={cause instanceof Error ? cause.message : 'Không tải được nội dung bài viết. Vui lòng thử lại.'} backHref={`/bai-viet/${slug}/`} backLabel="Tải lại bài viết" /></div></main>;
  }

  const [categoriesForSidebar, recentResult] = await Promise.all([
    getCachedPublicApi<{ data: PostCategory[] }>('/posts/categories', 300).then((response) => response.data).catch(() => []),
    getCachedPublicApi<{ data: PostPageResponse<PostListItem> }>('/posts?page=1&limit=6', 60).then((response) => response.data).catch(() => null),
  ]);
  const categories = post.categories.map(({ category }) => category);
  const related = post.relatedFrom.map(({ relatedPost }) => relatedPost).filter((item) => item.kind === 'ARTICLE' && item.slug);
  const canonical = absoluteSiteUrl(`/bai-viet/${post.slug}/`);
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.seoDescription || post.excerpt || undefined,
    datePublished: post.publishedAt || undefined,
    dateModified: post.updatedAt,
    mainEntityOfPage: canonical,
    ...(post.featuredImageKey ? { image: [getMediaUrl(post.featuredImageKey)] } : {}),
    author: post.author ? { '@type': 'Person', name: post.author.fullName } : { '@type': 'Organization', name: 'Ban biên tập PNTECH', url: SITE_URL },
    publisher: { '@type': 'Organization', name: 'PNTECH', url: SITE_URL },
  };

  return (
    <main className="article-detail-page min-h-[70vh] bg-slate-50 pb-16">
      <div className="mx-auto max-w-[1320px] px-4 pt-5 sm:px-6 lg:px-0">
        <Breadcrumb items={[{ label: 'Trang chủ', href: '/' }, { label: 'Bài viết', href: '/bai-viet/' }, ...(categories[0] ? [{ label: categories[0].name, href: `/bai-viet/?category=${categories[0].slug}` }] : []), { label: post.title }]} />
        <div className="mt-7 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="min-w-0">
            <article className="overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-sm">
              <header className="px-6 pb-2 pt-8 sm:px-10 sm:pt-12">
                <div className="flex flex-wrap gap-2">{categories.map((category) => <Link key={category.id} href={`/bai-viet/?category=${category.slug}`} className="rounded-[2px] bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800 hover:bg-[#e4f2cd]">{category.name}</Link>)}</div>
                <h1 className="mt-5 text-2xl font-black leading-tight tracking-tight text-slate-950 sm:text-4xl">{post.title}</h1>
                {post.excerpt && <p className="mt-4 text-[15px] leading-6 text-slate-600 sm:text-lg sm:leading-8">{post.excerpt}</p>}
                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500"><span className="inline-flex items-center gap-1.5"><UserRound className="h-4 w-4" />{post.author?.fullName || 'Ban biên tập PNTECH'}</span>{post.publishedAt && <time dateTime={post.publishedAt}>{new Date(post.publishedAt).toLocaleDateString('vi-VN')}</time>}</div>
              </header>
              {post.featuredImageKey && <div className="relative mx-6 mt-7 aspect-[16/8] overflow-hidden rounded-[2px] bg-slate-100 sm:mx-10"><Image src={getMediaUrl(post.featuredImageKey)} alt={post.featuredImageAlt || post.title} fill priority sizes="(max-width: 768px) 100vw, 1000px" className="object-contain" /></div>}
              <div className="px-6 pb-8 pt-5 sm:px-10 sm:pb-12"><RichContent content={post.content} /><div className="mt-10 flex flex-wrap gap-2 border-t border-slate-200 pt-5">{post.tags.map(({ tag }) => <Link key={tag.id} href={`/bai-viet/?tag=${encodeURIComponent(tag.slug)}`} className="rounded-[2px] bg-slate-100 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-[#edf7dc] hover:text-vnx-primary">#{tag.name}</Link>)}</div></div>
            </article>
            {related.length > 0 && <section className="mt-10"><div className="flex items-end justify-between"><div><p className="text-sm font-bold uppercase tracking-wider text-blue-700">Đọc thêm</p><h2 className="mt-1 text-xl font-black text-slate-950 sm:text-2xl">Bài viết liên quan</h2></div><Link href="/bai-viet/" className="text-sm font-semibold text-vnx-primary hover:underline">Tất cả bài viết</Link></div><div className="mt-5 grid gap-4 sm:grid-cols-2">{related.map((item) => <Link key={item.id} href={`/bai-viet/${item.slug}/`} className="rounded-[6px] border border-slate-200 bg-white p-5 transition hover:border-[#a8b7a1] hover:shadow-md"><h3 className="text-[15px] font-bold text-slate-900 hover:text-vnx-primary sm:text-base">{item.title}</h3>{item.excerpt && <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{item.excerpt}</p>}</Link>)}</div></section>}
          </div>
          <ArticleSidebar categories={categoriesForSidebar} relevantTags={post.tags.map(({ tag }) => tag)} latest={recentResult?.items ?? []} excludePostId={post.id} />
        </div>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
    </main>
  );
}
