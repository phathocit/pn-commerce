"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { RichContent } from "@/features/posts/components/rich-content";
import { getMediaUrl, type ApiProduct } from "@/lib/api/products";

export function ProductIntroPostsCarousel({ product }: { product: ApiProduct }) {
  const posts = product.introPosts?.filter((post) => post.id !== product.mainPost?.id) ?? [];
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const selectedPost = posts.find((post) => post.id === selectedPostId);

  if (!posts.length) return null;

  return <section className="mt-12">
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3"><span className="h-6 w-1 shrink-0 bg-[#3f594a]" /><h2 className="text-xl font-black uppercase text-[#202822] sm:text-2xl">Bài viết liên quan</h2></div>
      <div className="flex shrink-0 gap-2">
        <button type="button" aria-label="Bài viết trước" onClick={() => carouselRef.current?.scrollBy({ left: -carouselRef.current.clientWidth, behavior: "smooth" })} className="grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] border border-slate-300 bg-white text-slate-700 transition-colors hover:border-[#3f594a] hover:text-[#3f594a]"><ChevronLeft aria-hidden="true" className="h-5 w-5" /></button>
        <button type="button" aria-label="Bài viết tiếp theo" onClick={() => carouselRef.current?.scrollBy({ left: carouselRef.current.clientWidth, behavior: "smooth" })} className="grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] border border-slate-300 bg-white text-slate-700 transition-colors hover:border-[#3f594a] hover:text-[#3f594a]"><ChevronRight aria-hidden="true" className="h-5 w-5" /></button>
      </div>
    </div>
    <div ref={carouselRef} className="mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] sm:gap-4 [&::-webkit-scrollbar]:hidden">
      {posts.map((post) => <div key={post.id} className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-5rem)/6)]">
        <button type="button" aria-pressed={selectedPostId === post.id} onClick={() => setSelectedPostId((current) => current === post.id ? null : post.id)} className={`group flex h-full w-full cursor-pointer flex-col overflow-hidden border bg-white text-left transition ${selectedPostId === post.id ? "border-[#3f594a] shadow-[0_14px_35px_rgba(63,89,74,0.11)]" : "border-slate-200 hover:border-[#a8b7a1] hover:shadow-[0_14px_35px_rgba(63,89,74,0.11)]"}`}>
          <span className="relative block aspect-[4/3] overflow-hidden bg-slate-100">{post.featuredImageKey ? <Image src={getMediaUrl(post.featuredImageKey)} alt={post.featuredImageAlt || post.title} fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover" /> : <span className="absolute inset-0" />}</span>
          <span className="flex flex-1 flex-col p-4"><span className="text-xs font-bold text-[#3f594a]">Bài giới thiệu sản phẩm</span><span className="mt-2 line-clamp-2 min-h-12 text-sm font-bold leading-6 text-slate-900 group-hover:text-vnx-primary">{post.title}</span>{post.excerpt && <span className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500">{post.excerpt}</span>}<span className="mt-auto flex items-center justify-between gap-2 pt-4 text-sm font-bold text-[#3f594a]"><span>{selectedPostId === post.id ? "Đang xem bài" : "Đọc bài viết"}</span><ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${selectedPostId === post.id ? "rotate-180" : ""}`} /></span></span>
        </button>
      </div>)}
    </div>
    {selectedPost && <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-100 pb-4"><div><p className="text-xs font-bold uppercase tracking-wider text-vnx-primary">Bài giới thiệu sản phẩm</p><h3 className="mt-1 text-lg font-black leading-snug text-slate-900">{selectedPost.title}</h3></div><button type="button" onClick={() => setSelectedPostId(null)} className="shrink-0 cursor-pointer text-sm font-semibold text-slate-500 hover:text-vnx-primary">Thu gọn</button></div>
      {selectedPost.excerpt && <p className="mb-4 font-medium text-slate-600">{selectedPost.excerpt}</p>}
      {selectedPost.featuredImageKey && <div className="relative mb-5 aspect-[16/8] overflow-hidden rounded-[2px] bg-slate-50"><Image src={getMediaUrl(selectedPost.featuredImageKey)} alt={selectedPost.featuredImageAlt || selectedPost.title} fill sizes="(max-width: 1024px) 100vw, 1200px" className="object-contain" /></div>}
      <RichContent content={selectedPost.content} />
    </div>}
  </section>;
}
