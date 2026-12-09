"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, BookOpenText, FilePlus2, Loader2, Pencil, RefreshCw, Search, X } from "lucide-react";
import {
  archiveChatKnowledgeEntry,
  createChatKnowledgeEntry,
  getChatKnowledgeEntries,
  getChatKnowledgeEntry,
  updateChatKnowledgeEntry,
  type ChatKnowledgeCategory,
  type ChatKnowledgeEntry,
  type ChatKnowledgeInput,
  type ChatKnowledgeStatus,
  type ChatKnowledgeType,
} from "@/lib/api/chat-knowledge";
import { confirmAdminModalClose } from "@/lib/confirm-admin-modal-close";
import { AdminPageHeading, AdminPagination } from "../components/admin-list-controls";
import { AdminScrollArea } from "../components/admin-scroll-area";

const categoryLabels: Record<ChatKnowledgeCategory, string> = {
  PRODUCT: "Sản phẩm",
  ORDER: "Đơn hàng",
  SHIPPING: "Vận chuyển",
  WARRANTY: "Bảo hành",
  PAYMENT: "Thanh toán",
  RETURNS: "Đổi trả",
  TECH: "Kiến thức công nghệ",
  GENERAL: "Chung",
};

const statusLabels: Record<ChatKnowledgeStatus, string> = {
  DRAFT: "Bản nháp",
  PUBLISHED: "Đã xuất bản",
  ARCHIVED: "Đã lưu trữ",
};

const statusTone: Record<ChatKnowledgeStatus, string> = {
  DRAFT: "bg-amber-50 text-amber-800",
  PUBLISHED: "bg-emerald-50 text-emerald-800",
  ARCHIVED: "bg-slate-100 text-slate-600",
};

const inputClass = "mt-1.5 w-full rounded-[2px] border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]";
const labelClass = "block text-sm font-semibold text-slate-700";

type Draft = {
  entryType: ChatKnowledgeType;
  category: ChatKnowledgeCategory;
  title: string;
  question: string;
  content: string;
  keywords: string;
  status: ChatKnowledgeStatus;
  priority: string;
};

const emptyDraft = (): Draft => ({
  entryType: "FAQ",
  category: "GENERAL",
  title: "",
  question: "",
  content: "",
  keywords: "",
  status: "DRAFT",
  priority: "0",
});

function toDraft(entry?: ChatKnowledgeEntry): Draft {
  return entry ? {
    entryType: entry.entryType,
    category: entry.category,
    title: entry.title,
    question: entry.question ?? "",
    content: entry.content,
    keywords: entry.keywords.join(", "),
    status: entry.status,
    priority: String(entry.priority),
  } : emptyDraft();
}

function toPayload(draft: Draft): ChatKnowledgeInput {
  return {
    entryType: draft.entryType,
    category: draft.category,
    title: draft.title.trim(),
    question: draft.entryType === "FAQ" ? draft.question.trim() || null : null,
    content: draft.content.trim(),
    keywords: [...new Set(draft.keywords.split(",").map((keyword) => keyword.trim()).filter(Boolean))].slice(0, 20),
    status: draft.status,
    priority: Math.max(0, Math.min(1000, Number(draft.priority) || 0)),
  };
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

export function ChatKnowledgeManager() {
  const [entries, setEntries] = useState<ChatKnowledgeEntry[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [query, setQuery] = useState("");
  const [entryType, setEntryType] = useState<ChatKnowledgeType | "">("");
  const [category, setCategory] = useState<ChatKnowledgeCategory | "">("");
  const [status, setStatus] = useState<ChatKnowledgeStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ChatKnowledgeEntry | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await getChatKnowledgeEntries({ page, limit: 10, q: query.trim(), entryType, category, status });
      setEntries(result.data);
      setTotal(result.total);
      setTotalPages(Math.max(1, result.totalPages));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được FAQ và chính sách.");
    } finally {
      setLoading(false);
    }
  }, [page, query, entryType, category, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), query.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query]);

  const startCreate = () => {
    setEditing(null);
    setDraft(emptyDraft());
    setError("");
    setEditorOpen(true);
  };

  const startEdit = async (entry: ChatKnowledgeEntry) => {
    setEditing(entry);
    setDraft(toDraft(entry));
    setError("");
    setEditorOpen(true);
    try {
      const latest = await getChatKnowledgeEntry(entry.id);
      setEditing(latest);
      setDraft(toDraft(latest));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được nội dung FAQ/chính sách.");
    }
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditing(null);
    setDraft(emptyDraft());
    setError("");
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.title.trim() || !draft.content.trim() || (draft.entryType === "FAQ" && !draft.question.trim())) {
      setError(draft.entryType === "FAQ" ? "Hãy nhập tiêu đề, câu hỏi và nội dung trả lời." : "Hãy nhập tiêu đề và nội dung chính sách.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const input = toPayload(draft);
      if (editing) await updateChatKnowledgeEntry(editing.id, input);
      else await createChatKnowledgeEntry(input);
      closeEditor();
      setNotice(input.status === "PUBLISHED"
        ? "Đã xuất bản nguồn FAQ/chính sách. Nội dung chưa được kết nối với chatbot."
        : "Đã lưu nội dung FAQ/chính sách. Nội dung chưa được kết nối với chatbot.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được FAQ/chính sách.");
    } finally {
      setSaving(false);
    }
  };

  const archive = async (entry: ChatKnowledgeEntry) => {
    if (!window.confirm(`Lưu trữ “${entry.title}”? Nội dung này sẽ không còn là nguồn có thể dùng cho chatbot sau này.`)) return;
    setError("");
    setNotice("");
    try {
      await archiveChatKnowledgeEntry(entry);
      setNotice("Đã lưu trữ nội dung.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu trữ được nội dung.");
    }
  };

  return <div className="flex h-full min-h-0 w-full flex-col gap-4">
    <AdminPageHeading
      title="FAQ & chính sách"
      description="Quản lý nguồn trả lời chính thức để kết nối với Chat AI ở bước sau."
      action={<button type="button" onClick={() => void load()} disabled={loading} aria-label="Làm mới FAQ và chính sách" title="Làm mới" className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>}
    />

    <div role="note" className="flex shrink-0 items-start gap-3 rounded-[2px] border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
      <BookOpenText size={18} className="mt-0.5 shrink-0 text-sky-700" aria-hidden="true" />
      <p><span className="font-semibold">Kho nguồn tri thức:</span> nội dung ở đây hiện chỉ được quản lý trong Admin. Xuất bản chưa tự kết nối nội dung với chatbot.</p>
    </div>

    {error && !editorOpen && <p role="alert" className="shrink-0 rounded-[2px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="shrink-0 rounded-[2px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white shadow-sm">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div><h2 className="font-bold text-slate-900">Nguồn tri thức <span className="ml-1 text-sm font-medium text-slate-500">({total})</span></h2><p className="mt-0.5 text-xs text-slate-500">Bản nháp và nội dung đã xuất bản được giữ riêng khỏi bài viết website.</p></div>
        <button type="button" onClick={startCreate} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-3 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><FilePlus2 size={15} /> Thêm FAQ/chính sách</button>
      </div>

      <div className="grid shrink-0 gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="relative sm:col-span-2 xl:col-span-1"><span className="sr-only">Tìm FAQ và chính sách</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Tìm tiêu đề, câu hỏi, từ khóa" className="h-10 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
        <label><span className="sr-only">Lọc loại nội dung</span><select aria-label="Lọc loại nội dung" value={entryType} onChange={(event) => { setEntryType(event.target.value as ChatKnowledgeType | ""); setPage(1); }} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm text-slate-700"><option value="">Tất cả loại</option><option value="FAQ">FAQ</option><option value="POLICY">Chính sách</option></select></label>
        <label><span className="sr-only">Lọc nhóm nội dung</span><select aria-label="Lọc nhóm nội dung" value={category} onChange={(event) => { setCategory(event.target.value as ChatKnowledgeCategory | ""); setPage(1); }} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm text-slate-700"><option value="">Tất cả nhóm</option>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label><span className="sr-only">Lọc trạng thái</span><select aria-label="Lọc trạng thái" value={status} onChange={(event) => { setStatus(event.target.value as ChatKnowledgeStatus | ""); setPage(1); }} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm text-slate-700"><option value="">Tất cả trạng thái</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>

      <AdminScrollArea><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm">
        <thead className="sticky top-0 z-[1] border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th scope="col" className="px-4 py-3">Nội dung</th><th scope="col" className="px-3 py-3">Loại / nhóm</th><th scope="col" className="px-3 py-3">Trạng thái</th><th scope="col" className="px-3 py-3">Cập nhật</th><th scope="col" className="px-4 py-3 text-right">Thao tác</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {loading ? <tr><td colSpan={5} className="px-4 py-14 text-center text-slate-500"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Đang tải nội dung…</td></tr>
            : entries.length === 0 ? <tr><td colSpan={5} className="px-4 py-14 text-center text-slate-500">Chưa có FAQ/chính sách phù hợp.</td></tr>
              : entries.map((entry) => <tr key={entry.id} className="align-top hover:bg-slate-50">
                <td className="max-w-xl px-4 py-3.5"><p className="font-semibold text-slate-900">{entry.title}</p>{entry.question && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{entry.question}</p>}<p className="mt-1 line-clamp-2 whitespace-pre-line text-xs text-slate-500">{entry.content}</p>{entry.keywords.length > 0 && <p className="mt-2 truncate text-[11px] text-slate-400">Từ khóa: {entry.keywords.join(", ")}</p>}</td>
                <td className="whitespace-nowrap px-3 py-3.5"><span className="font-medium text-slate-800">{entry.entryType === "FAQ" ? "FAQ" : "Chính sách"}</span><span className="mt-1 block text-xs text-slate-500">{categoryLabels[entry.category]}</span></td>
                <td className="px-3 py-3.5"><span className={`whitespace-nowrap rounded-[2px] px-2 py-1 text-xs font-semibold ${statusTone[entry.status]}`}>{statusLabels[entry.status]}</span></td>
                <td className="whitespace-nowrap px-3 py-3.5 text-xs text-slate-500">{formatDate(entry.updatedAt)}</td>
                <td className="whitespace-nowrap px-4 py-3.5 text-right"><div className="inline-flex items-center gap-1"><button type="button" onClick={() => void startEdit(entry)} aria-label={`Sửa ${entry.title}`} title="Sửa" className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-vnx-primary hover:bg-[#edf7dc]"><Pencil size={15} /></button>{entry.status !== "ARCHIVED" && <button type="button" onClick={() => void archive(entry)} aria-label={`Lưu trữ ${entry.title}`} title="Lưu trữ" className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-slate-600 hover:bg-slate-100"><Archive size={15} /></button>}</div></td>
              </tr>)}
        </tbody>
      </table></div></AdminScrollArea>
      <AdminPagination page={page} pages={totalPages} total={total} label="mục tri thức" onPageChange={setPage} />
    </section>

    {editorOpen && <EntryEditor
      editing={editing}
      draft={draft}
      saving={saving}
      error={error}
      onChange={setDraft}
      onClose={() => confirmAdminModalClose(closeEditor)}
      onSubmit={(event) => void save(event)}
    />}
  </div>;
}

function EntryEditor({
  editing,
  draft,
  saving,
  error,
  onChange,
  onClose,
  onSubmit,
}: {
  editing: ChatKnowledgeEntry | null;
  draft: Draft;
  saving: boolean;
  error: string;
  onChange: (draft: Draft) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange({ ...draft, [key]: value });
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-3 sm:p-5">
    <form role="dialog" aria-modal="true" aria-labelledby="chat-knowledge-editor-title" onSubmit={onSubmit} className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-[2px] border border-slate-200 bg-white shadow-2xl">
      <header className="sticky top-0 z-[1] flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4"><div><h2 id="chat-knowledge-editor-title" className="text-lg font-bold text-slate-900">{editing ? "Chỉnh sửa nguồn tri thức" : "Thêm FAQ/chính sách"}</h2><p className="mt-1 text-xs text-slate-500">Nội dung sẽ chỉ dùng cho chatbot sau khi có bước kết nối riêng.</p></div><button type="button" onClick={onClose} aria-label="Đóng" className="rounded-[2px] p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></header>
      <div className="space-y-4 p-5">
        {error && <p role="alert" className="rounded-[2px] border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>Loại nội dung<select required value={draft.entryType} onChange={(event) => set("entryType", event.target.value as ChatKnowledgeType)} className={inputClass}><option value="FAQ">FAQ / câu hỏi thường gặp</option><option value="POLICY">Chính sách</option></select></label>
          <label className={labelClass}>Nhóm nội dung<select required value={draft.category} onChange={(event) => set("category", event.target.value as ChatKnowledgeCategory)} className={inputClass}>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>
        <label className={labelClass}>Tiêu đề<input required maxLength={180} value={draft.title} onChange={(event) => set("title", event.target.value)} placeholder={draft.entryType === "FAQ" ? "Ví dụ: Thời hạn bảo hành laptop" : "Ví dụ: Chính sách bảo hành"} className={inputClass} /></label>
        {draft.entryType === "FAQ" && <label className={labelClass}>Câu hỏi khách thường đặt<textarea required rows={2} maxLength={500} value={draft.question} onChange={(event) => set("question", event.target.value)} placeholder="Ví dụ: Laptop được bảo hành trong bao lâu?" className={`${inputClass} resize-y`} /></label>}
        <label className={labelClass}>Nội dung trả lời<textarea required rows={9} maxLength={20000} value={draft.content} onChange={(event) => set("content", event.target.value)} placeholder="Viết nội dung chính xác, dễ hiểu. Dùng xuống dòng để chia ý; chỉ nhập thông tin đã được PNTECH xác nhận." className={`${inputClass} resize-y leading-6`} /><span className="mt-1 block text-right text-xs font-normal text-slate-400">{draft.content.length.toLocaleString("vi-VN")}/20.000 ký tự</span></label>
        <label className={labelClass}>Từ khóa tìm kiếm<input value={draft.keywords} onChange={(event) => set("keywords", event.target.value)} placeholder="bảo hành, thời hạn, laptop" className={inputClass} /><span className="mt-1 block text-xs font-normal text-slate-500">Phân cách từ khóa bằng dấu phẩy.</span></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>Trạng thái<select value={draft.status} onChange={(event) => set("status", event.target.value as ChatKnowledgeStatus)} className={inputClass}><option value="DRAFT">Bản nháp</option><option value="PUBLISHED">Đã xuất bản</option>{editing?.status === "ARCHIVED" && <option value="ARCHIVED">Đã lưu trữ</option>}</select><span className="mt-1 block text-xs font-normal text-slate-500">Xuất bản đánh dấu nội dung sẵn sàng làm nguồn chatbot ở giai đoạn sau.</span></label>
          <label className={labelClass}>Mức ưu tiên<input type="number" min={0} max={1000} step={1} value={draft.priority} onChange={(event) => set("priority", event.target.value)} className={inputClass} /><span className="mt-1 block text-xs font-normal text-slate-500">Dùng để xếp thứ tự ưu tiên khi kết nối chatbot.</span></label>
        </div>
      </div>
      <footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4"><button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Hủy</button><button type="submit" disabled={saving} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-wait disabled:opacity-60">{saving && <Loader2 size={15} className="animate-spin" />}{saving ? "Đang lưu…" : "Lưu nội dung"}</button></footer>
    </form>
  </div>;
}
