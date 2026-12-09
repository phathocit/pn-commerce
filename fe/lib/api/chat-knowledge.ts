import { browserApi } from "@/lib/http/browser-api";

export type ChatKnowledgeType = "FAQ" | "POLICY";
export type ChatKnowledgeCategory =
  | "PRODUCT"
  | "ORDER"
  | "SHIPPING"
  | "WARRANTY"
  | "PAYMENT"
  | "RETURNS"
  | "TECH"
  | "GENERAL";
export type ChatKnowledgeStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type ChatKnowledgeEntry = {
  id: string;
  entryType: ChatKnowledgeType;
  category: ChatKnowledgeCategory;
  title: string;
  question: string | null;
  content: string;
  keywords: string[];
  status: ChatKnowledgeStatus;
  priority: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
};

export type ChatKnowledgeInput = Pick<
  ChatKnowledgeEntry,
  "entryType" | "category" | "title" | "content" | "keywords" | "status" | "priority"
> & { question?: string | null };

export type ChatKnowledgePage = {
  data: ChatKnowledgeEntry[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type ChatKnowledgeFilters = {
  page?: number;
  limit?: number;
  q?: string;
  entryType?: ChatKnowledgeType | "";
  category?: ChatKnowledgeCategory | "";
  status?: ChatKnowledgeStatus | "";
};

function queryString(filters: ChatKnowledgeFilters) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return params.toString();
}

const endpoint = "/chat/admin/chat-knowledge";

export const getChatKnowledgeEntries = (filters: ChatKnowledgeFilters) =>
  browserApi<ChatKnowledgePage>(`${endpoint}?${queryString(filters)}`, { cache: "no-store" });

export const getChatKnowledgeEntry = (id: string) =>
  browserApi<ChatKnowledgeEntry>(`${endpoint}/${encodeURIComponent(id)}`, { cache: "no-store" });

export const createChatKnowledgeEntry = (input: ChatKnowledgeInput) =>
  browserApi<ChatKnowledgeEntry>(endpoint, { method: "POST", body: JSON.stringify(input) });

export const updateChatKnowledgeEntry = (id: string, input: ChatKnowledgeInput) =>
  browserApi<ChatKnowledgeEntry>(`${endpoint}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });

export const archiveChatKnowledgeEntry = (entry: ChatKnowledgeEntry) =>
  updateChatKnowledgeEntry(entry.id, {
    entryType: entry.entryType,
    category: entry.category,
    title: entry.title,
    question: entry.question,
    content: entry.content,
    keywords: entry.keywords,
    priority: entry.priority,
    status: "ARCHIVED",
  });
