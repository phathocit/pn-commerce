"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpenText, FileText, Tags } from "lucide-react";
import { PostsManager } from "../posts/posts-manager";
import { PostCategoriesManager } from "../post-categories/post-categories-manager";
import { ChatKnowledgeManager } from "./chat-knowledge-manager";

const tabs = [
  { id: "posts", label: "Bài viết", icon: FileText },
  { id: "taxonomy", label: "Danh mục bài viết & tag", icon: Tags },
  { id: "knowledge", label: "FAQ & chính sách", icon: BookOpenText },
] as const;

type ContentTab = (typeof tabs)[number]["id"];

function ContentTabs() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const activeTab: ContentTab = tabs.some((tab) => tab.id === requested) ? requested as ContentTab : "posts";

  function selectTab(tab: ContentTab) {
    router.replace(`/admin/content?tab=${tab}`, { scroll: false });
  }

  return (
    <section className="flex h-full min-h-0 w-full flex-col gap-3">
      <nav aria-label="Quản lý nội dung" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => selectTab(id)}
            className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 border-b-2 px-4 text-sm font-semibold transition-colors ${activeTab === id ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"}`}
          >
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1">
        {activeTab === "posts" ? <PostsManager /> : activeTab === "taxonomy" ? <PostCategoriesManager /> : <ChatKnowledgeManager />}
      </div>
    </section>
  );
}

export default function AdminContentPage() {
  return <Suspense fallback={<div className="p-5 text-sm text-slate-500">Đang mở nội dung…</div>}><ContentTabs /></Suspense>;
}
