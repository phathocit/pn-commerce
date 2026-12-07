import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SectionHeading } from "./section-heading";
import { getHomePublicPostCategories, type PostListItem } from "@/lib/api/posts";
import { ArticleSectionContent } from "./article-section-content";
import { getCachedPublicApi } from "@/lib/api/public-cache";

export async function ArticleSection() {
  let posts: PostListItem[] = [];
  let unavailable = false;
  let categories = [] as Awaited<ReturnType<typeof getHomePublicPostCategories>>;
  try {
    const [postResponse, categoryResponse] = await Promise.all([
      getCachedPublicApi<{ data: { items: PostListItem[] } }>("/posts?page=1&limit=7", 300),
      getCachedPublicApi<{ data: Awaited<ReturnType<typeof getHomePublicPostCategories>> }>("/posts/categories", 300),
    ]);
    posts = postResponse.data.items;
    categories = categoryResponse.data;
  } catch {
    unavailable = true;
  }

  return (
    <section id="articles" className="mx-auto flex min-h-0 w-full max-w-[1320px] flex-col justify-center px-3 py-16 sm:px-6 lg:px-0 lg:py-20">
      <div className="flex items-end justify-between gap-5 border-b border-slate-200 pb-4">
        <SectionHeading title="Bài viết & Tin tức" />
        <Link className="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-bold text-vnx-primary transition hover:underline" href="/bai-viet/">
          Xem tất cả <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <ArticleSectionContent initialPosts={posts} categories={categories} unavailable={unavailable} />
    </section>
  );
}
