"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CalendarDays, LoaderCircle, Newspaper, UserRound } from "lucide-react";
import { getMediaUrl } from "@/lib/api/products";
import type { PostCategory, PostListItem, PostPageResponse } from "@/lib/api/posts";
import { withApiTrailingSlash } from "@/lib/api/client";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "/api/v1";

function articleHref(post: PostListItem) {
  return `/bai-viet/${post.slug}/`;
}

function publishedDate(value: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
}

function PostImage({ post, sizes, className = "", fit = "contain", frameClassName = "bg-slate-50" }: { post: PostListItem; sizes: string; className?: string; fit?: "contain" | "cover"; frameClassName?: string }) {
  return (
    <div className={`relative overflow-hidden ${frameClassName} ${className}`}>
      {post.featuredImageKey ? (
        <Image alt={post.featuredImageAlt || post.title} className={fit === "cover" ? "object-cover" : "object-contain"} fill sizes={sizes} src={getMediaUrl(post.featuredImageKey)} />
      ) : (
        <div className="flex h-full min-h-24 items-center justify-center bg-gradient-to-br from-[#f3efe6] to-[#e8ece3] text-[#3f594a]"><Newspaper className="h-9 w-9" /></div>
      )}
    </div>
  );
}

export function ArticleSectionContent({
  initialPosts,
  categories,
  unavailable,
}: {
  initialPosts: PostListItem[];
  categories: PostCategory[];
  unavailable: boolean;
}) {
  const [posts, setPosts] = useState(initialPosts);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  async function chooseCategory(slug: string | null) {
    setActiveCategory(slug);
    setLoadError(false);
    if (!slug) {
      setPosts(initialPosts);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}${withApiTrailingSlash(`/posts?${new URLSearchParams({ category: slug, page: "1", limit: "7" })}`)}`, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("Không tải được bài viết theo danh mục");
      const envelope = await response.json() as { data: PostPageResponse<PostListItem> };
      setPosts(envelope.data.items ?? []);
    } catch {
      setPosts([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  const [featured, ...sidePosts] = posts;

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2" aria-label="Lọc bài viết theo danh mục">
        <span className="basis-full text-xs font-bold uppercase tracking-wide text-slate-500 sm:basis-auto sm:mr-1">Chủ đề</span>
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <button type="button" disabled={loading} onClick={() => void chooseCategory(null)} aria-pressed={activeCategory === null} className={`flex min-h-10 cursor-pointer items-center justify-center rounded-[4px] border px-2 py-2 text-center text-xs font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 sm:px-3 sm:text-sm ${activeCategory === null ? "border-vnx-primary bg-vnx-primary text-white" : "border-slate-200 bg-white text-slate-700 hover:border-vnx-primary hover:text-vnx-primary"}`}>
            Tất cả
          </button>
          {categories.slice(0, 8).map((category) => (
            <button key={category.id} type="button" disabled={loading} onClick={() => void chooseCategory(category.slug)} aria-pressed={activeCategory === category.slug} className={`flex min-h-10 cursor-pointer items-center justify-center rounded-[4px] border px-2 py-2 text-center text-xs font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 sm:px-3 sm:text-sm ${activeCategory === category.slug ? "border-vnx-primary bg-vnx-primary text-white" : "border-slate-200 bg-white text-slate-700 hover:border-vnx-primary hover:text-vnx-primary"}`}>
              {category.name}
            </button>
          ))}
          {loading && <LoaderCircle aria-label="Đang lọc bài viết" className="col-span-full justify-self-end h-4 w-4 animate-spin text-vnx-primary sm:ml-1 sm:self-center" />}
        </div>
      </div>

      {loadError || unavailable ? (
        <div className="mt-5 rounded-[4px] border border-amber-200 bg-amber-50 px-5 py-8 text-center">
          <p className="font-semibold text-slate-800">Chưa thể tải bài viết lúc này.</p>
          <button type="button" onClick={() => void chooseCategory(activeCategory)} className="mt-2 cursor-pointer text-sm font-semibold text-vnx-primary hover:underline">Thử lại</button>
        </div>
      ) : !featured ? (
        <div className="mt-5 rounded-[4px] border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-500">
          {activeCategory ? "Danh mục này chưa có bài viết." : "Bài viết mới sẽ được cập nhật tại đây."}
        </div>
      ) : (
        <div className={`mt-5 grid gap-5 transition-opacity lg:grid-cols-[7fr_3fr] ${loading ? "opacity-60" : "opacity-100"}`}>
          <article className="group overflow-hidden rounded-[4px] border border-slate-200 bg-white shadow-sm transition hover:border-vnx-primary/40 hover:shadow-md">
            <Link href={articleHref(featured)} className="flex h-full flex-col" aria-label={featured.title}>
              <PostImage post={featured} sizes="(max-width: 640px) 100vw, 68vw" className="aspect-[19/10] w-full" fit="cover" frameClassName="bg-white" />
              <div className="flex flex-1 flex-col items-start p-5 sm:p-6 lg:p-6">
                <div className="flex flex-wrap gap-2">
                  {featured.categories.slice(0, 2).map(({ category }) => <span key={category.id} className="rounded-[4px] bg-[#e8ece3] px-2.5 py-1 text-xs font-bold text-[#34483c]">{category.name}</span>)}
                  <span className="rounded-[4px] bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{activeCategory ? "Theo chủ đề" : "Mới nhất"}</span>
                </div>
                <h3 className="mt-3 line-clamp-3 text-base font-bold leading-snug text-slate-900 transition-colors group-hover:text-vnx-primary sm:text-2xl">{featured.title}</h3>
                {featured.excerpt && <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">{featured.excerpt}</p>}
                <div className="mt-4 flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500"><time dateTime={featured.publishedAt ?? undefined} className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />{publishedDate(featured.publishedAt)}</time><span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5" />{featured.author?.fullName || "Ban biên tập PNTECH"}</span></div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-vnx-primary">Đọc bài <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
                </div>
              </div>
            </Link>
          </article>

          <div className="grid content-start gap-2">
            {sidePosts.slice(0, 6).map((post, index) => (
              <article key={post.id} className={`group overflow-hidden rounded-[4px] border border-slate-200 bg-white shadow-sm transition hover:border-vnx-primary/40 hover:shadow-md ${index > 3 ? "hidden lg:block" : ""}`}>
                <Link href={articleHref(post)} className="grid min-h-[96px] grid-cols-[96px_1fr] sm:grid-cols-[112px_1fr]" aria-label={post.title}>
                  <PostImage post={post} sizes="112px" className="h-full min-h-[96px] lg:min-h-full" />
                  <div className="flex min-w-0 flex-col justify-center p-3 sm:p-4">
                    <div className="mb-1.5 flex flex-wrap gap-1.5">{post.categories.slice(0, 1).map(({ category }) => <span key={category.id} className="line-clamp-1 text-xs font-bold uppercase tracking-wide text-vnx-primary">{category.name}</span>)}</div>
                    <h3 className="line-clamp-2 text-sm font-bold leading-5 text-slate-900 transition-colors group-hover:text-vnx-primary sm:text-sm">{post.title}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500"><time dateTime={post.publishedAt ?? undefined}>{publishedDate(post.publishedAt)}</time><span>·</span><span className="truncate">{post.author?.fullName || "Ban biên tập PNTECH"}</span></div>
                  </div>
                </Link>
              </article>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
