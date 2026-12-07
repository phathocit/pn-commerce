import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PostKind, PostStatus } from 'src/../generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { SavePostDto, SavePostTaxonomyDto } from './dto/post.dto';

const ADMIN_INCLUDE = {
  categories: { include: { category: true } },
  tags: { include: { tag: true } },
  relatedFrom: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      relatedPost: {
        select: { id: true, title: true, kind: true, slug: true, status: true, featuredImageKey: true },
      },
    },
  },
  productIntroLinks: {
    include: { product: { select: { id: true, name: true, slug: true, status: true, deletedAt: true } } },
  },
  productForIntro: { select: { id: true, name: true, slug: true, status: true, deletedAt: true } },
  author: { select: { id: true, fullName: true, avatarStorageKey: true } },
} satisfies Prisma.PostInclude;

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function hasMeaningfulContent(content: unknown): boolean {
  if (!content || typeof content !== 'object') return false;
  const visit = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false;
    const record = node as Record<string, unknown>;
    if (typeof record.text === 'string' && record.text.trim()) return true;
    if (record.type === 'image' && typeof record.attrs === 'object' && record.attrs) return true;
    return Array.isArray(record.content) && record.content.some(visit);
  };
  return visit(content);
}

function validateDocument(content: unknown, depth = 0): boolean {
  if (depth > 20 || !content || typeof content !== 'object' || Array.isArray(content)) return false;
  const node = content as Record<string, unknown>;
  const allowedNodes = new Set([
    'doc', 'paragraph', 'heading', 'text', 'hardBreak', 'blockquote', 'bulletList',
    'orderedList', 'listItem', 'horizontalRule', 'image', 'table', 'tableRow',
    'tableHeader', 'tableCell', 'codeBlock',
  ]);
  if (typeof node.type !== 'string' || !allowedNodes.has(node.type)) return false;
  if (node.type === 'text' && typeof node.text !== 'string') return false;
  if (node.marks !== undefined && !Array.isArray(node.marks)) return false;
  if (Array.isArray(node.marks)) {
    const allowedMarks = new Set(['bold', 'italic', 'strike', 'underline', 'link', 'textStyle', 'code']);
    if (!node.marks.every((mark) => !!mark && typeof mark === 'object' && allowedMarks.has(String((mark as Record<string, unknown>).type)))) return false;
    for (const rawMark of node.marks) {
      const mark = rawMark as Record<string, unknown>;
      const attrs = mark.attrs && typeof mark.attrs === 'object' ? mark.attrs as Record<string, unknown> : {};
      if (mark.type === 'link') {
        const href = attrs.href;
        if (typeof href !== 'string' || !/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(href) || /^\/(\/|\\)/.test(href)) return false;
      }
    }
  }
  if (node.content !== undefined && (!Array.isArray(node.content) || !node.content.every((child) => validateDocument(child, depth + 1)))) return false;
  if (node.attrs !== undefined && (!node.attrs || typeof node.attrs !== 'object' || Array.isArray(node.attrs))) return false;
  if (node.type === 'image') {
    const src = (node.attrs as Record<string, unknown> | undefined)?.src;
    const isPostStorageKey = typeof src === 'string'
      && /^posts\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9][A-Za-z0-9._-]*\.(?:jpe?g|png|webp)$/i.test(src);
    if (typeof src !== 'string' || !(/^(https:\/\/|\/media\/)/i.test(src) || isPostStorageKey) || src.includes('..')) return false;
  }
  return true;
}

export function countPostImages(featuredImageKey: string | null | undefined, content: unknown) {
  const sources = new Set<string>();
  if (featuredImageKey) sources.add(featuredImageKey);

  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const node = value as Record<string, unknown>;
    const attrs = node.attrs && typeof node.attrs === 'object' ? node.attrs as Record<string, unknown> : null;
    if (node.type === 'image' && typeof attrs?.src === 'string') sources.add(attrs.src);
    if (Array.isArray(node.content)) node.content.forEach(visit);
  };
  visit(content);
  return sources.size;
}

@Injectable()
export class PostService {
  constructor(private readonly prisma: PrismaService) {}

  async listAdmin(query: { q?: string; kind?: PostKind; status?: PostStatus; categoryId?: string; fromDate?: string; toDate?: string; dateField?: 'updatedAt' | 'publishedAt'; page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const where: Prisma.PostWhereInput = { deletedAt: null };
    if (query.kind) where.kind = query.kind;
    if (query.status) where.status = query.status;
    if (query.categoryId) where.categories = { some: { categoryId: query.categoryId } };
    const dateField = query.dateField === 'publishedAt' ? 'publishedAt' : 'updatedAt';
    const from = query.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(query.fromDate) ? new Date(`${query.fromDate}T00:00:00.000+07:00`) : undefined;
    const to = query.toDate && /^\d{4}-\d{2}-\d{2}$/.test(query.toDate) ? new Date(`${query.toDate}T23:59:59.999+07:00`) : undefined;
    if (dateField === 'publishedAt' && (from || to)) where.publishedAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
    if (dateField === 'updatedAt' && (from || to)) where.updatedAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
    const and: Prisma.PostWhereInput[] = [];
    if (query.q?.trim()) and.push({ OR: [
        { title: { contains: query.q.trim(), mode: 'insensitive' } },
        { slug: { contains: query.q.trim(), mode: 'insensitive' } },
      ] });
    if (and.length) where.AND = and;
    const categoryScope: Prisma.PostWhereInput = { ...where };
    delete categoryScope.categories;
    const kindScope: Prisma.PostWhereInput = { ...where };
    delete kindScope.kind;
    const statusScope: Prisma.PostWhereInput = { ...where };
    delete statusScope.status;
    const kindValues = [PostKind.ARTICLE, PostKind.PRODUCT_INTRO];
    const statusValues = [PostStatus.DRAFT, PostStatus.PUBLISHED, PostStatus.ARCHIVED];
    const [items, total, categoryTotal, categories, kindCounts, kindTotal, statusCounts, statusTotal] = await Promise.all([
      this.prisma.post.findMany({ where, include: ADMIN_INCLUDE, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.post.count({ where }),
      this.prisma.post.count({ where: categoryScope }),
      this.prisma.postCategory.findMany({ where: { deletedAt: null }, select: { id: true, name: true, _count: { select: { posts: { where: { post: categoryScope } } } } }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      Promise.all(kindValues.map((kind) => this.prisma.post.count({ where: { ...kindScope, kind } }))),
      this.prisma.post.count({ where: kindScope }),
      Promise.all(statusValues.map((status) => this.prisma.post.count({ where: { ...statusScope, status } }))),
      this.prisma.post.count({ where: statusScope }),
    ]);
    return {
      items, page, limit, total, totalPages: Math.ceil(total / limit),
      categoryTotal,
      categoryFacets: categories.map(({ _count, ...category }) => ({ ...category, count: _count.posts })),
      kindTotal,
      kindFacets: kindValues.map((value, index) => ({ value, count: kindCounts[index] })),
      statusTotal,
      statusFacets: statusValues.map((value, index) => ({ value, count: statusCounts[index] })),
    };
  }

  async getAdmin(id: string) {
    const post = await this.prisma.post.findFirst({ where: { id, deletedAt: null }, include: ADMIN_INCLUDE });
    if (!post) throw new NotFoundException('Không tìm thấy bài viết');
    return post;
  }

  async save(id: string | undefined, dto: SavePostDto, actorId?: string) {
    const existing = id ? await this.getAdmin(id) : null;
    const title = dto.title.trim();
    const slug = dto.kind === PostKind.ARTICLE ? slugify(dto.slug?.trim() || title) : null;
    const categoryIds = [...new Set(dto.categoryIds ?? [])];
    const tagIds = [...new Set(dto.tagIds ?? [])];
    const relatedPostIds = [...new Set(dto.relatedPostIds ?? [])];
    const mainProductId = dto.kind === PostKind.PRODUCT_INTRO ? dto.mainProductId || null : null;
    const authorId = dto.authorId === undefined ? existing?.authorId ?? null : dto.authorId || null;
    const isPublishing = dto.status === PostStatus.PUBLISHED;

    if (dto.content && Buffer.byteLength(JSON.stringify(dto.content), 'utf8') > 2_000_000) {
      throw new BadRequestException('Nội dung bài viết vượt quá giới hạn 2 MB.');
    }
    if (dto.content && !validateDocument(dto.content)) {
      throw new BadRequestException('Nội dung có cấu trúc không được hỗ trợ. Hãy lưu lại bằng trình soạn thảo.');
    }
    if (isPublishing) {
      if (!title || !hasMeaningfulContent(dto.content)) throw new BadRequestException('Bài xuất bản cần có tiêu đề và nội dung.');
      if (!categoryIds.length) throw new BadRequestException('Bài xuất bản cần ít nhất một danh mục.');
      if (dto.kind === PostKind.ARTICLE && !slug) throw new BadRequestException('Bài viết cần có slug hợp lệ.');
      if (dto.kind === PostKind.PRODUCT_INTRO && !mainProductId) throw new BadRequestException('Bài giới thiệu cần gắn với một sản phẩm.');
      if (existing?.status !== PostStatus.PUBLISHED) {
        const imageCount = countPostImages(dto.featuredImageKey, dto.content);
        if (imageCount < 3 || imageCount > 6) {
          throw new BadRequestException(`Bài viết mới cần từ 3 đến 6 ảnh để xuất bản (hiện có ${imageCount} ảnh).`);
        }
      }
    }
    if (slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new BadRequestException('Slug chỉ gồm chữ thường, số và dấu gạch ngang.');
    if (dto.kind === PostKind.PRODUCT_INTRO && mainProductId && relatedPostIds.length) {
      // Product intro links point only to public ARTICLE entries.
    }
    if (relatedPostIds.includes(id ?? '')) throw new BadRequestException('Bài viết không thể tự liên kết với chính nó.');
    if (relatedPostIds.length > 6) throw new BadRequestException('Chỉ được chọn tối đa 6 bài liên quan.');

    const [categories, tags, related, product, author] = await Promise.all([
      categoryIds.length ? this.prisma.postCategory.findMany({ where: { id: { in: categoryIds }, status: 'ACTIVE', deletedAt: null } }) : [],
      tagIds.length ? this.prisma.postTag.findMany({ where: { id: { in: tagIds }, status: 'ACTIVE', deletedAt: null } }) : [],
      relatedPostIds.length ? this.prisma.post.findMany({ where: { id: { in: relatedPostIds }, kind: PostKind.ARTICLE, status: PostStatus.PUBLISHED, deletedAt: null } }) : [],
      mainProductId ? this.prisma.product.findFirst({ where: { id: mainProductId, ...(isPublishing ? { status: 'PUBLISHED' as const } : {}), deletedAt: null } }) : null,
      authorId ? this.prisma.user.findFirst({ where: { id: authorId, role: { roleName: 'ADMIN' }, status: 'ACTIVE', deletedAt: null }, select: { id: true } }) : null,
    ]);
    if (isPublishing && categories.length !== categoryIds.length) throw new BadRequestException('Chỉ danh mục đang hoạt động mới dùng được khi xuất bản.');
    if (tags.length !== tagIds.length) throw new BadRequestException('Có tag không còn hoạt động. Hãy tải lại lựa chọn.');
    if (related.length !== relatedPostIds.length) throw new BadRequestException('Bài liên quan phải là ARTICLE đang xuất bản.');
    if (mainProductId && !product) throw new BadRequestException(isPublishing ? 'Chỉ được gắn bài giới thiệu với sản phẩm đang xuất bản.' : 'Không tìm thấy sản phẩm liên kết.');
    if (authorId && !author) throw new BadRequestException('Tác giả phải là tài khoản quản trị đang hoạt động.');

    if (slug) {
      const collision = await this.prisma.post.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
      if (collision) throw new ConflictException('Slug này đã được sử dụng bởi bài viết khác.');
    }

    const previouslyLinkedProductId = existing?.productIntroLinks[0]?.product.id ?? existing?.productForIntro?.id ?? null;
    try {
      return await this.prisma.$transaction(async (tx) => {
      const content = dto.content == null ? Prisma.DbNull : (dto.content as Prisma.InputJsonValue);
      const publishedAt = isPublishing ? (existing?.publishedAt ?? new Date()) : (existing?.publishedAt ?? null);
      const data = {
        title,
        slug,
        kind: dto.kind,
        excerpt: dto.excerpt?.trim() || null,
        content,
        featuredImageKey: dto.featuredImageKey || null,
        featuredImageAlt: dto.featuredImageAlt?.trim() || null,
        seoTitle: dto.seoTitle?.trim() || null,
        seoDescription: dto.seoDescription?.trim() || null,
        status: dto.status,
        publishedAt,
        authorId,
      };
      const saved = existing
        ? await tx.post.update({ where: { id: existing.id }, data })
        : await tx.post.create({ data });

      if (previouslyLinkedProductId && previouslyLinkedProductId !== mainProductId) {
        await tx.productIntroPost.deleteMany({ where: { productId: previouslyLinkedProductId, postId: saved.id } });
        await this.syncProductIntroPrimary(tx, previouslyLinkedProductId);
      }
      if (mainProductId) {
        const currentLink = await tx.productIntroPost.findUnique({ where: { postId: saved.id }, select: { productId: true, sortOrder: true } });
        if (currentLink && currentLink.productId !== mainProductId) {
          throw new ConflictException('Bài này đã được liên kết với một sản phẩm khác.');
        }
        if (!currentLink) {
          const lastLink = await tx.productIntroPost.aggregate({ where: { productId: mainProductId }, _max: { sortOrder: true } });
          await tx.productIntroPost.create({ data: { productId: mainProductId, postId: saved.id, sortOrder: (lastLink._max.sortOrder ?? -1) + 1 } });
        }
        await this.syncProductIntroPrimary(tx, mainProductId);
      }

      await tx.postCategoryLink.deleteMany({ where: { postId: saved.id } });
      await tx.postTagLink.deleteMany({ where: { postId: saved.id } });
      await tx.postRelatedLink.deleteMany({ where: { postId: saved.id } });
      if (categoryIds.length) await tx.postCategoryLink.createMany({ data: categoryIds.map((categoryId) => ({ postId: saved.id, categoryId })) });
      if (tagIds.length) await tx.postTagLink.createMany({ data: tagIds.map((tagId) => ({ postId: saved.id, tagId })) });
      if (relatedPostIds.length) await tx.postRelatedLink.createMany({ data: relatedPostIds.map((relatedPostId, sortOrder) => ({ postId: saved.id, relatedPostId, sortOrder })) });
      const result = await tx.post.findUniqueOrThrow({ where: { id: saved.id }, include: ADMIN_INCLUDE });
      if (actorId) {
        const contentChanged = existing
          ? JSON.stringify(existing.content) !== JSON.stringify(dto.content ?? null)
          : Boolean(dto.content);
        const auditSnapshot = (post: typeof result, isContentChanged: boolean) => ({
          title: post.title,
          kind: post.kind,
          slug: post.slug,
          status: post.status,
          excerpt: post.excerpt,
          author: post.author?.fullName ?? null,
          categories: post.categories.map(({ category }) => category.name),
          tags: post.tags.map(({ tag }) => tag.name),
          relatedPosts: post.relatedFrom.map(({ relatedPost }) => relatedPost.title),
          mainProduct: post.productForIntro?.name ?? null,
          featuredImage: post.featuredImageKey ? { alt: post.featuredImageAlt, key: post.featuredImageKey } : null,
          seoTitle: post.seoTitle,
          seoDescription: post.seoDescription,
          contentChanged: isContentChanged,
          contentLength: JSON.stringify(post.content ?? '').length,
          publishedAt: post.publishedAt?.toISOString() ?? null,
        });
        const action = !existing ? 'POST_CREATED'
          : existing.status !== PostStatus.PUBLISHED && result.status === PostStatus.PUBLISHED ? 'POST_PUBLISHED'
            : existing.status === PostStatus.PUBLISHED && result.status !== PostStatus.PUBLISHED ? 'POST_UNPUBLISHED'
              : 'POST_UPDATED';
        await tx.auditLog.create({ data: {
          userId: actorId,
          action,
          resourceType: 'POST',
          resourceId: result.id,
          before: existing ? auditSnapshot(existing, false) : Prisma.DbNull,
          after: auditSnapshot(result, contentChanged),
        } });
      }
      return result;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Slug hoặc liên kết bài giới thiệu đã được sử dụng. Hãy tải lại dữ liệu và thử lại.');
      }
      throw error;
    }
  }

  async softDelete(id: string, actorId?: string) {
    const existing = await this.getAdmin(id);
    return this.prisma.$transaction(async (tx) => {
      const deletedAt = new Date();
      const deleted = await tx.post.update({ where: { id }, data: { deletedAt, status: PostStatus.ARCHIVED }, include: ADMIN_INCLUDE });
      if (actorId) await tx.auditLog.create({ data: {
        userId: actorId,
        action: 'POST_DELETED',
        resourceType: 'POST',
        resourceId: id,
        before: {
          title: existing.title, kind: existing.kind, slug: existing.slug, status: existing.status,
          categories: existing.categories.map(({ category }) => category.name),
          tags: existing.tags.map(({ tag }) => tag.name),
          relatedPosts: existing.relatedFrom.map(({ relatedPost }) => relatedPost.title),
        },
        after: {
          title: deleted.title, kind: deleted.kind, status: deleted.status, deleted: true,
          categories: deleted.categories.map(({ category }) => category.name),
          tags: deleted.tags.map(({ tag }) => tag.name),
          relatedPosts: deleted.relatedFrom.map(({ relatedPost }) => relatedPost.title),
        },
      } });
      return deleted;
    });
  }

  private async syncProductIntroPrimary(tx: Prisma.TransactionClient, productId: string) {
    const first = await tx.productIntroPost.findFirst({ where: { productId }, orderBy: [{ sortOrder: 'asc' }, { postId: 'asc' }], select: { postId: true } });
    await tx.product.update({ where: { id: productId }, data: { mainPostId: first?.postId ?? null } });
  }

  async linkProductIntroPosts(productId: string, postIds: unknown, actorId?: string) {
    if (!Array.isArray(postIds) || postIds.some((id) => typeof id !== 'string' || !id) || new Set(postIds).size !== postIds.length) {
      throw new BadRequestException('Danh sách bài giới thiệu không hợp lệ.');
    }
    if (postIds.length > 50) throw new BadRequestException('Mỗi sản phẩm có thể liên kết tối đa 50 bài giới thiệu.');

    const product = await this.prisma.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true } });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm.');
    const [posts, currentLinks, legacyOwner, beforeLinks] = await Promise.all([
      this.prisma.post.findMany({ where: { id: { in: postIds as string[] }, kind: PostKind.PRODUCT_INTRO, deletedAt: null }, select: { id: true } }),
      this.prisma.productIntroPost.findMany({ where: { postId: { in: postIds as string[] } }, select: { productId: true, postId: true } }),
      this.prisma.product.findFirst({ where: { mainPostId: { in: postIds as string[] }, id: { not: productId } }, select: { name: true } }),
      this.prisma.productIntroPost.findMany({ where: { productId }, orderBy: { sortOrder: 'asc' }, include: { post: { select: { id: true, title: true } } } }),
    ]);
    if (posts.length !== postIds.length) throw new BadRequestException('Chỉ có thể chọn bài giới thiệu sản phẩm chưa bị xóa.');
    const conflict = currentLinks.find((link) => link.productId !== productId);
    if (conflict || legacyOwner) throw new ConflictException(`Bài giới thiệu đã được gắn với sản phẩm khác${legacyOwner ? ` “${legacyOwner.name}”` : ''}.`);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.productIntroPost.deleteMany({ where: { productId } });
        if (postIds.length) await tx.productIntroPost.createMany({ data: (postIds as string[]).map((postId, sortOrder) => ({ productId, postId, sortOrder })) });
        await tx.product.update({ where: { id: productId }, data: { mainPostId: (postIds[0] as string | undefined) ?? null } });
        const links = await tx.productIntroPost.findMany({ where: { productId }, orderBy: { sortOrder: 'asc' }, include: { post: { select: { id: true, title: true, kind: true, status: true, slug: true } } } });
        if (actorId) await tx.auditLog.create({ data: {
          userId: actorId,
          action: 'PRODUCT_INTRO_POSTS_UPDATED',
          resourceType: 'PRODUCT',
          resourceId: productId,
          before: { primaryPost: beforeLinks[0]?.post.title ?? null, introPosts: beforeLinks.map(({ post }) => post.title) },
          after: { primaryPost: links[0]?.post.title ?? null, introPosts: links.map(({ post }) => post.title) },
        } });
        return { mainPost: links[0]?.post ?? null, introPosts: links.map(({ post }) => post) };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Bài giới thiệu đã được gắn với sản phẩm khác.');
      throw error;
    }
  }

  async linkProductMainPost(productId: string, postId: string | null) {
    const existing = await this.prisma.productIntroPost.findMany({ where: { productId }, orderBy: { sortOrder: 'asc' }, select: { postId: true } });
    const postIds = postId
      ? [postId, ...existing.map(({ postId: id }) => id).filter((id) => id !== postId)]
      : existing.slice(1).map(({ postId: id }) => id);
    return this.linkProductIntroPosts(productId, postIds);
  }

  async publicList(query: { q?: string; category?: string; tag?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(24, Math.max(1, Number(query.limit) || 12));
    const where: Prisma.PostWhereInput = {
      status: PostStatus.PUBLISHED,
      deletedAt: null,
      kind: PostKind.ARTICLE,
    };
    if (query.category) where.categories = { some: { category: { slug: query.category, status: 'ACTIVE', deletedAt: null } } };
    if (query.tag) where.tags = { some: { tag: { slug: query.tag, status: 'ACTIVE', deletedAt: null } } };
    if (query.q?.trim()) where.AND = [{ OR: [{ title: { contains: query.q.trim(), mode: 'insensitive' } }, { excerpt: { contains: query.q.trim(), mode: 'insensitive' } }] }];
    const [items, total] = await this.prisma.$transaction([
      this.prisma.post.findMany({
        where,
        select: {
          id: true,
          title: true,
          slug: true,
          excerpt: true,
          featuredImageKey: true,
          featuredImageAlt: true,
          publishedAt: true,
          author: { select: { id: true, fullName: true } },
          categories: { select: { category: { select: { id: true, name: true } } } },
          tags: { select: { tag: { select: { id: true, name: true } } } },
        },
        orderBy: { publishedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.post.count({ where }),
    ]);
    return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  async publicArticle(slug: string) {
    const post = await this.prisma.post.findFirst({
      where: { slug, kind: PostKind.ARTICLE, status: PostStatus.PUBLISHED, deletedAt: null },
      include: { categories: { include: { category: true } }, tags: { include: { tag: true } }, author: { select: { id: true, fullName: true, avatarStorageKey: true } }, relatedFrom: { orderBy: { sortOrder: 'asc' }, where: { relatedPost: { status: PostStatus.PUBLISHED, deletedAt: null } }, include: { relatedPost: { include: { categories: { include: { category: true } }, tags: { include: { tag: true } }, productForIntro: { select: { id: true, name: true, slug: true } } } } } }, productForIntro: true },
    });
    if (!post) throw new NotFoundException('Không tìm thấy bài viết');
    return post;
  }

  async sitemapArticles() {
    return this.prisma.post.findMany({
      where: { kind: PostKind.ARTICLE, status: PostStatus.PUBLISHED, deletedAt: null },
      select: { slug: true, updatedAt: true, publishedAt: true },
      orderBy: { publishedAt: 'desc' },
    }).then((posts) => posts.filter((post): post is typeof post & { slug: string } => Boolean(post.slug)));
  }

  async options() {
    const [categories, tags, relatedArticles, productIntroPosts, authors] = await Promise.all([
      this.prisma.postCategory.findMany({ where: { status: 'ACTIVE', deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.postTag.findMany({ where: { status: 'ACTIVE', deletedAt: null }, orderBy: { name: 'asc' } }),
      this.prisma.post.findMany({ where: { kind: PostKind.ARTICLE, status: PostStatus.PUBLISHED, deletedAt: null }, select: { id: true, title: true, slug: true, kind: true, featuredImageKey: true }, orderBy: { publishedAt: 'desc' } }),
      this.prisma.post.findMany({ where: { kind: PostKind.PRODUCT_INTRO, status: { in: [PostStatus.DRAFT, PostStatus.PUBLISHED] }, deletedAt: null }, select: { id: true, title: true, slug: true, kind: true, status: true, featuredImageKey: true, productIntroLinks: { select: { productId: true } } }, orderBy: { updatedAt: 'desc' }, take: 200 }),
      this.prisma.user.findMany({ where: { role: { roleName: 'ADMIN' }, status: 'ACTIVE', deletedAt: null }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }),
    ]);
    return { categories, tags, relatedArticles, productIntroPosts: productIntroPosts.map(({ productIntroLinks, ...post }) => ({ ...post, linkedProductId: productIntroLinks[0]?.productId ?? null })), authors };
  }

  async searchProductOptions(query?: string) {
    const q = query?.trim().replace(/\s+/g, ' ').slice(0, 100) ?? '';
    if (q.length < 2) return [];
    return this.prisma.product.findMany({
      where: {
        deletedAt: null,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { slug: { contains: q, mode: 'insensitive' } },
          { variants: { some: { deletedAt: null, sku: { contains: q, mode: 'insensitive' } } } },
        ],
      },
      select: { id: true, name: true, slug: true, status: true },
      orderBy: { name: 'asc' },
      take: 10,
    });
  }

  async listCategories(includeInactive = false) {
    return this.prisma.postCategory.findMany({
      where: {
        deletedAt: null,
        ...(includeInactive ? {} : {
          status: 'ACTIVE',
          posts: { some: { post: { kind: PostKind.ARTICLE, status: PostStatus.PUBLISHED, deletedAt: null } } },
        }),
      },
      include: { _count: { select: { posts: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async listPublicTags() {
    return this.prisma.postTag.findMany({
      where: {
        status: 'ACTIVE', deletedAt: null,
        posts: { some: { post: { kind: PostKind.ARTICLE, status: PostStatus.PUBLISHED, deletedAt: null } } },
      },
      include: {
        _count: {
          select: {
            posts: { where: { post: { kind: PostKind.ARTICLE, status: PostStatus.PUBLISHED, deletedAt: null } } },
          },
        },
      },
      orderBy: { name: 'asc' },
    }).then((tags) => tags
      .sort((a, b) => b._count.posts - a._count.posts)
      .map(({ _count, ...tag }) => tag));
  }

  async saveCategory(id: string | undefined, dto: SavePostTaxonomyDto, actorId?: string) {
    const slug = slugify(dto.slug?.trim() || dto.name);
    if (!slug) throw new BadRequestException('Tên hoặc slug danh mục không hợp lệ.');
    const existing = await this.prisma.postCategory.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) } });
    if (existing) throw new ConflictException('Slug danh mục đã tồn tại.');
    if (id && dto.status === 'INACTIVE') {
      const published = await this.prisma.postCategoryLink.count({ where: { categoryId: id, post: { status: PostStatus.PUBLISHED, deletedAt: null } } });
      if (published) throw new BadRequestException('Danh mục đang được bài đã xuất bản sử dụng. Hãy chuyển các bài đó trước.');
    }
    const before = id ? await this.prisma.postCategory.findUnique({ where: { id } }) : null;
    return this.prisma.$transaction(async (tx) => {
      const saved = id
        ? await tx.postCategory.update({ where: { id }, data: { name: dto.name.trim(), slug, sortOrder: dto.sortOrder, status: dto.status } })
        : await tx.postCategory.create({ data: { name: dto.name.trim(), slug, sortOrder: dto.sortOrder ?? 0, status: dto.status ?? 'ACTIVE' } });
      if (actorId) await tx.auditLog.create({ data: {
        userId: actorId,
        action: id ? 'POST_CATEGORY_UPDATED' : 'POST_CATEGORY_CREATED',
        resourceType: 'POST_CATEGORY',
        resourceId: saved.id,
        before: before ? { name: before.name, slug: before.slug, status: before.status, sortOrder: before.sortOrder } : Prisma.DbNull,
        after: { name: saved.name, slug: saved.slug, status: saved.status, sortOrder: saved.sortOrder },
      } });
      return saved;
    });
  }

  async deleteCategory(id: string, actorId?: string) {
    const count = await this.prisma.postCategoryLink.count({ where: { categoryId: id, post: { status: PostStatus.PUBLISHED, deletedAt: null } } });
    if (count) throw new BadRequestException('Danh mục đang được bài đã xuất bản sử dụng. Hãy chuyển các bài đó trước.');
    const before = await this.prisma.postCategory.findUniqueOrThrow({ where: { id } });
    return this.prisma.$transaction(async (tx) => {
      const deleted = await tx.postCategory.update({ where: { id }, data: { status: 'INACTIVE', deletedAt: new Date() } });
      if (actorId) await tx.auditLog.create({ data: {
        userId: actorId, action: 'POST_CATEGORY_DELETED', resourceType: 'POST_CATEGORY', resourceId: id,
        before: { name: before.name, slug: before.slug, status: before.status, sortOrder: before.sortOrder },
        after: { name: deleted.name, slug: deleted.slug, status: deleted.status, sortOrder: deleted.sortOrder, deleted: true },
      } });
      return deleted;
    });
  }

  async listTags() {
    return this.prisma.postTag.findMany({ where: { deletedAt: null }, include: { _count: { select: { posts: true } } }, orderBy: { name: 'asc' } });
  }

  async saveTag(id: string | undefined, dto: SavePostTaxonomyDto, actorId?: string) {
    const slug = slugify(dto.slug?.trim() || dto.name);
    if (!slug) throw new BadRequestException('Tên hoặc slug tag không hợp lệ.');
    const existing = await this.prisma.postTag.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) } });
    if (existing) throw new ConflictException('Slug tag đã tồn tại.');
    if (id && dto.status === 'INACTIVE') {
      const published = await this.prisma.postTagLink.count({ where: { tagId: id, post: { status: PostStatus.PUBLISHED, deletedAt: null } } });
      if (published) throw new BadRequestException('Tag đang được bài đã xuất bản sử dụng. Hãy gỡ tag khỏi các bài trước.');
    }
    const before = id ? await this.prisma.postTag.findUnique({ where: { id } }) : null;
    return this.prisma.$transaction(async (tx) => {
      const saved = id
        ? await tx.postTag.update({ where: { id }, data: { name: dto.name.trim(), slug, status: dto.status } })
        : await tx.postTag.create({ data: { name: dto.name.trim(), slug, status: dto.status ?? 'ACTIVE' } });
      if (actorId) await tx.auditLog.create({ data: {
        userId: actorId,
        action: id ? 'POST_TAG_UPDATED' : 'POST_TAG_CREATED',
        resourceType: 'POST_TAG',
        resourceId: saved.id,
        before: before ? { name: before.name, slug: before.slug, status: before.status } : Prisma.DbNull,
        after: { name: saved.name, slug: saved.slug, status: saved.status },
      } });
      return saved;
    });
  }

  async deleteTag(id: string, actorId?: string) {
    const count = await this.prisma.postTagLink.count({ where: { tagId: id, post: { status: PostStatus.PUBLISHED, deletedAt: null } } });
    if (count) throw new BadRequestException('Tag đang được bài đã xuất bản sử dụng. Hãy gỡ tag khỏi các bài trước.');
    const before = await this.prisma.postTag.findUniqueOrThrow({ where: { id } });
    return this.prisma.$transaction(async (tx) => {
      const deleted = await tx.postTag.update({ where: { id }, data: { status: 'INACTIVE', deletedAt: new Date() } });
      if (actorId) await tx.auditLog.create({ data: {
        userId: actorId, action: 'POST_TAG_DELETED', resourceType: 'POST_TAG', resourceId: id,
        before: { name: before.name, slug: before.slug, status: before.status },
        after: { name: deleted.name, slug: deleted.slug, status: deleted.status, deleted: true },
      } });
      return deleted;
    });
  }
}
