import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, BookOpenText, FolderOpen, Hash } from 'lucide-react';
import { getMediaUrl } from '@/lib/api/products';
import type { PostCategory, PostListItem, PostTag } from '@/lib/api/posts';

type ArticleSidebarProps = {
  categories: PostCategory[];
  relevantTags: PostTag[];
  latest: PostListItem[];
  activeCategory?: string;
  activeTag?: string;
  excludePostId?: string;
};

export function ArticleSidebar({
  categories,
  relevantTags,
  latest,
  activeCategory,
  activeTag,
  excludePostId,
}: ArticleSidebarProps) {
  const recentArticles = latest.filter((post) => post.id !== excludePostId).slice(0, 5);

  return (
    <aside className="lg:sticky lg:top-24">
      <div className="overflow-hidden rounded-[6px] border border-slate-200 bg-white shadow-sm">
      <section>
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <BookOpenText className="h-4 w-4 text-vnx-primary" />
          <h2 className="font-bold text-slate-900">Bài viết mới nhất</h2>
        </div>
        {recentArticles.length ? (
          <div className="divide-y divide-slate-100 px-5">
            {recentArticles.map((post) => (
              <Link key={post.id} href={`/bai-viet/${post.slug}/`} className="group flex gap-3 py-4">
                {post.featuredImageKey ? (
                  <Image
                    src={getMediaUrl(post.featuredImageKey)}
                    alt=""
                    width={72}
                    height={60}
                    unoptimized
                    className="h-[60px] w-[72px] shrink-0 rounded-[2px] border border-slate-100 bg-slate-50 object-cover"
                  />
                ) : (
                  <span className="grid h-[60px] w-[72px] shrink-0 place-items-center rounded-[2px] bg-blue-50 text-vnx-primary">
                    <BookOpenText className="h-5 w-5" />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="line-clamp-2 text-sm font-semibold leading-5 text-slate-800 group-hover:text-vnx-primary">
                    {post.title}
                  </span>
                  {post.publishedAt ? (
                    <time dateTime={post.publishedAt} className="mt-1.5 block text-xs text-slate-500">
                      {new Date(post.publishedAt).toLocaleDateString('vi-VN')}
                    </time>
                  ) : null}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="px-5 py-4 text-sm text-slate-500">Chưa có bài viết mới.</p>
        )}
        <Link href="/bai-viet/" className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm font-semibold text-vnx-primary hover:bg-[#edf7dc]/60">
          Xem tất cả bài viết <ArrowUpRight className="h-4 w-4" />
        </Link>
      </section>

      <section className="border-t border-slate-200 p-5 pt-7">
        <div className="mb-3 flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-vnx-primary" />
          <h2 className="font-bold text-slate-900">Danh mục bài viết</h2>
        </div>
        {categories.length ? (
          <ul className="space-y-1">
            {categories.slice(0, 8).map((category) => (
              <li key={category.id}>
                <Link
                  href={`/bai-viet/?category=${encodeURIComponent(category.slug)}`}
                  aria-current={activeCategory === category.slug ? 'page' : undefined}
                  className={`flex items-center justify-between rounded-[2px] px-2.5 py-2 text-sm transition ${activeCategory === category.slug ? 'bg-blue-50 font-semibold text-vnx-primary' : 'text-slate-600 hover:bg-slate-50 hover:text-vnx-primary'}`}
                >
                  <span className="truncate">{category.name}</span>
                  <ArrowUpRight className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Danh mục sẽ được cập nhật sớm.</p>
        )}
      </section>

      {relevantTags.length > 0 && <section className="border-t border-slate-200 p-5 pt-7">
        <div className="mb-3 flex items-center gap-2">
          <Hash className="h-4 w-4 text-vnx-primary" />
          <h2 className="font-bold text-slate-900">Chủ đề nổi bật</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {relevantTags.map((tag) => (
            <Link
              key={tag.id}
              href={`/bai-viet/?tag=${encodeURIComponent(tag.slug)}`}
              aria-current={activeTag === tag.slug ? 'page' : undefined}
              className={`rounded-[2px] border px-2.5 py-1.5 text-xs font-medium transition ${activeTag === tag.slug ? 'border-blue-200 bg-blue-50 text-vnx-primary' : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-[#a8b7a1] hover:bg-[#edf7dc] hover:text-vnx-primary'}`}
            >
              #{tag.name}
            </Link>
          ))}
        </div>
      </section>}
      </div>
    </aside>
  );
}
