'use client';

import { useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import type { PostCategory, PostTag } from '@/lib/api/posts';

export function ArticleFilters({
  query,
  category,
  tag,
  categories,
  tags,
}: {
  query?: string;
  category?: string;
  tag?: string;
  categories: PostCategory[];
  tags: PostTag[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-w-0 rounded-[6px] border border-slate-200 bg-white px-2 py-1 sm:p-2 xl:w-fit xl:justify-self-end">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="article-filter-form"
        onClick={() => setOpen((current) => !current)}
        className="flex h-10 w-full cursor-pointer items-center justify-between px-1 text-sm font-semibold text-slate-700 sm:hidden"
      >
        <span className="inline-flex items-center gap-2"><Search className="h-4 w-4 text-vnx-primary" /> Tìm kiếm và lọc bài viết</span>
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-300 ease-in-out sm:grid-rows-[1fr] ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div id="article-filter-form" className={`min-h-0 overflow-hidden transition-[opacity,visibility] duration-200 sm:visible sm:opacity-100 ${open ? 'visible opacity-100' : 'invisible opacity-0 delay-200'}`}>
          <form method="get" className="flex w-full min-w-0 flex-col gap-2 border-t border-slate-200 pt-2 sm:flex-row sm:flex-wrap sm:items-center sm:border-0 sm:pt-0 xl:w-auto xl:flex-nowrap">
            <input name="q" defaultValue={query} placeholder="Tìm bài viết..." className="h-10 w-full min-w-0 flex-1 rounded-[6px] border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-vnx-primary sm:h-9 sm:w-auto xl:w-[300px] xl:flex-none" />
            <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:w-auto sm:flex-1 xl:flex-none">
              <select name="category" defaultValue={category ?? ''} className="h-9 w-full min-w-0 rounded-[6px] border border-slate-300 bg-white px-2 py-1 text-sm xl:w-[170px]"><option value="">Tất cả danh mục</option>{categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select>
              <select name="tag" defaultValue={tag ?? ''} className="h-9 w-full min-w-0 rounded-[6px] border border-slate-300 bg-white px-2 py-1 text-sm xl:w-[130px]"><option value="">Tất cả tag</option>{tags.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select>
            </div>
            <button className="h-9 w-full shrink-0 cursor-pointer rounded-[6px] bg-vnx-primary px-3 text-sm font-bold text-white transition hover:bg-vnx-primary-hover sm:w-auto">Tìm bài</button>
          </form>
        </div>
      </div>
    </div>
  );
}
