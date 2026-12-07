export type ChatMessage = {
  id: string;
  conversationId: string;
  authorId: string | null;
  senderName: string;
  source: "WEB_CUSTOMER" | "WEB_ADMIN" | "TELEGRAM_ADMIN" | "AI_ASSISTANT" | "AI_SUGGESTION" | "FACEBOOK_CUSTOMER" | "FACEBOOK_ADMIN";
  visibility: "CUSTOMER" | "INTERNAL";
  content: string;
  imageStorageKey?: string | null;
  batchGroupId?: string | null;
  productContext?: {
    productId: string;
    name: string;
    slug: string;
    imageStorageKey: string | null;
    variantId: string | null;
    variantLabel: string | null;
    variantPrice?: string | null;
    variantComparePrice?: string | null;
    inventoryMode?: "TRACKED" | "ORDER_ON_REQUEST" | null;
    availableQuantity?: number | null;
  } | null;
  createdAt: string;
};

export type ChatConversation = {
  id: string;
  channel?: "WEB" | "FACEBOOK";
  status: "OPEN" | "CLOSED";
  controlMode?: "AI_ACTIVE" | "AI_ASSIST";
  assignmentStatus?: "UNASSIGNED" | "WAITING" | "ASSIGNED";
  assignedAdminId?: string | null;
  assignedAdmin?: { id: string; fullName: string } | null;
  pendingAssigneeId?: string | null;
  pendingAssignee?: { id: string; fullName: string } | null;
  waitingSince?: string | null;
  controlVersion?: number;
  lastMessageAt: string | null;
  adminReadAt?: string | null;
  customer: { id: string; fullName: string; email: string; phone?: string | null };
  guestName?: string | null;
  guestPhone?: string | null;
  messages: Array<{
    content: string;
    senderName: string;
    createdAt: string;
    visibility: "CUSTOMER" | "INTERNAL";
  }>;
  unread: boolean;
};
