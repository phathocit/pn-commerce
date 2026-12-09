import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ChatKnowledgeCategory,
  ChatKnowledgeEntryType,
  ChatKnowledgeStatus,
  Prisma,
} from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

type KnowledgeInput = {
  entryType?: ChatKnowledgeEntryType;
  category?: ChatKnowledgeCategory;
  title?: string;
  question?: string | null;
  content?: string;
  keywords?: string[];
  status?: ChatKnowledgeStatus;
  priority?: number;
};

type ListInput = {
  q?: string;
  entryType?: ChatKnowledgeEntryType;
  category?: ChatKnowledgeCategory;
  status?: ChatKnowledgeStatus;
  page?: number;
  limit?: number;
};

const entryTypes = Object.values(ChatKnowledgeEntryType);
const categories = Object.values(ChatKnowledgeCategory);
const statuses = Object.values(ChatKnowledgeStatus);

@Injectable()
export class KnowledgeBaseService {
  constructor(private readonly prisma: PrismaService) {}

  async list(input: ListInput) {
    const page = input.page ?? 1;
    const limit = Math.min(input.limit ?? 20, 100);
    const q = input.q?.trim();
    const where: Prisma.ChatKnowledgeEntryWhereInput = {
      ...(input.entryType ? { entryType: input.entryType } : {}),
      ...(input.category ? { category: input.category } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { question: { contains: q, mode: 'insensitive' } },
              { content: { contains: q, mode: 'insensitive' } },
              { keywords: { has: q } },
            ],
          }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.chatKnowledgeEntry.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.chatKnowledgeEntry.count({ where }),
    ]);
    return { data, page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  get(id: string) {
    return this.prisma.chatKnowledgeEntry.findUnique({ where: { id } });
  }

  async create(input: unknown, actorId: string) {
    const value = this.validate(input);
    const status = value.status ?? ChatKnowledgeStatus.DRAFT;
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.chatKnowledgeEntry.create({
        data: {
          entryType: value.entryType!,
          category: value.category!,
          title: value.title!,
          question: value.question ?? null,
          content: value.content!,
          keywords: value.keywords ?? [],
          status,
          priority: value.priority ?? 0,
          publishedAt: status === ChatKnowledgeStatus.PUBLISHED ? new Date() : null,
          updatedById: actorId,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: actorId,
          action: status === ChatKnowledgeStatus.PUBLISHED ? 'CHAT_KNOWLEDGE_PUBLISHED' : 'CHAT_KNOWLEDGE_CREATED',
          resourceType: 'CHAT_KNOWLEDGE',
          resourceId: entry.id,
          after: this.auditSnapshot(entry),
        },
      });
      return entry;
    });
  }

  async update(id: string, input: unknown, actorId: string) {
    const existing = await this.get(id);
    if (!existing) throw new NotFoundException('Không tìm thấy nội dung FAQ/chính sách.');
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new BadRequestException('Dữ liệu FAQ/chính sách không hợp lệ.');

    const body = input as KnowledgeInput;
    const merged = this.validate({
      entryType: body.entryType ?? existing.entryType,
      category: body.category ?? existing.category,
      title: body.title ?? existing.title,
      question: body.question === undefined ? existing.question : body.question,
      content: body.content ?? existing.content,
      keywords: body.keywords ?? existing.keywords,
      status: body.status ?? existing.status,
      priority: body.priority ?? existing.priority,
    });
    const nextStatus = merged.status!;
    const publishedAt = nextStatus === ChatKnowledgeStatus.DRAFT
      ? null
      : nextStatus === ChatKnowledgeStatus.PUBLISHED
        ? existing.publishedAt ?? new Date()
        : existing.publishedAt;

    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.chatKnowledgeEntry.update({
        where: { id },
        data: {
          entryType: merged.entryType,
          category: merged.category,
          title: merged.title,
          question: merged.question,
          content: merged.content,
          keywords: merged.keywords,
          status: nextStatus,
          priority: merged.priority,
          publishedAt,
          updatedById: actorId,
        },
      });
      const action = nextStatus === ChatKnowledgeStatus.ARCHIVED && existing.status !== nextStatus
        ? 'CHAT_KNOWLEDGE_ARCHIVED'
        : nextStatus === ChatKnowledgeStatus.PUBLISHED && existing.status !== nextStatus
          ? 'CHAT_KNOWLEDGE_PUBLISHED'
          : nextStatus === ChatKnowledgeStatus.DRAFT && existing.status === ChatKnowledgeStatus.PUBLISHED
            ? 'CHAT_KNOWLEDGE_UNPUBLISHED'
            : 'CHAT_KNOWLEDGE_UPDATED';
      await tx.auditLog.create({
        data: {
          userId: actorId,
          action,
          resourceType: 'CHAT_KNOWLEDGE',
          resourceId: entry.id,
          before: this.auditSnapshot(existing),
          after: this.auditSnapshot(entry),
        },
      });
      return entry;
    });
  }

  private validate(input: unknown): Required<Pick<KnowledgeInput, 'entryType' | 'category' | 'title' | 'content'>> & KnowledgeInput {
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new BadRequestException('Dữ liệu FAQ/chính sách không hợp lệ.');
    const body = input as KnowledgeInput;
    if (!entryTypes.includes(body.entryType as ChatKnowledgeEntryType))
      throw new BadRequestException('Loại nội dung không hợp lệ.');
    if (!categories.includes(body.category as ChatKnowledgeCategory))
      throw new BadRequestException('Chủ đề FAQ/chính sách không hợp lệ.');
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200)
      throw new BadRequestException('Tiêu đề phải có từ 1 đến 200 ký tự.');
    if (body.question !== undefined && body.question !== null &&
      (typeof body.question !== 'string' || body.question.trim().length > 500))
      throw new BadRequestException('Câu hỏi gợi ý không được vượt quá 500 ký tự.');
    if (typeof body.content !== 'string' || !body.content.trim() || body.content.length > 30_000)
      throw new BadRequestException('Nội dung phải có từ 1 đến 30.000 ký tự.');
    if (body.status !== undefined && !statuses.includes(body.status))
      throw new BadRequestException('Trạng thái FAQ/chính sách không hợp lệ.');
    if (body.priority !== undefined && (!Number.isInteger(body.priority) || body.priority < -1000 || body.priority > 1000))
      throw new BadRequestException('Độ ưu tiên phải là số nguyên từ -1000 đến 1000.');
    if (body.keywords !== undefined && (!Array.isArray(body.keywords) || body.keywords.length > 30 ||
      body.keywords.some((keyword) => typeof keyword !== 'string' || !keyword.trim() || keyword.trim().length > 80)))
      throw new BadRequestException('Từ khóa phải là danh sách tối đa 30 mục, mỗi mục tối đa 80 ký tự.');

    return {
      ...body,
      entryType: body.entryType!,
      category: body.category!,
      title: body.title.trim(),
      question: typeof body.question === 'string' ? body.question.trim() || null : body.question,
      content: body.content.trim(),
      keywords: [...new Set((body.keywords ?? []).map((keyword) => keyword.trim()))],
      status: body.status,
      priority: body.priority,
    };
  }

  private auditSnapshot(entry: {
    id: string;
    entryType: ChatKnowledgeEntryType;
    category: ChatKnowledgeCategory;
    title: string;
    question: string | null;
    content: string;
    keywords: string[];
    status: ChatKnowledgeStatus;
    priority: number;
    publishedAt: Date | null;
  }) {
    return {
      entryType: entry.entryType,
      category: entry.category,
      title: entry.title,
      question: entry.question,
      contentLength: entry.content.length,
      keywordCount: entry.keywords.length,
      status: entry.status,
      priority: entry.priority,
      publishedAt: entry.publishedAt?.toISOString() ?? null,
    };
  }
}
