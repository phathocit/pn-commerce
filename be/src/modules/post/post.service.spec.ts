import { PostService, countPostImages } from './post.service';

describe('PostService', () => {
  it('counts distinct featured and in-content images', () => {
    expect(countPostImages('cover.webp', {
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'cover.webp' } },
        { type: 'paragraph', content: [{ type: 'image', attrs: { src: 'inside.webp' } }] },
        { type: 'image', attrs: { src: 'third.webp' } },
      ],
    })).toBe(3);
  });

  it('keeps full article bodies out of the public list query', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      post: { findMany, count },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const service = new PostService(prisma as never);

    await service.publicList({ page: 1, limit: 12 });

    const query = findMany.mock.calls[0][0];
    expect(query.select).toMatchObject({
      id: true,
      title: true,
      excerpt: true,
      featuredImageKey: true,
      publishedAt: true,
    });
    expect(query.select).not.toHaveProperty('content');
    expect(query).not.toHaveProperty('include');
  });

  it('requires 3 to 6 images when a new post is published', async () => {
    const service = new PostService({} as never);
    await expect(service.save(undefined, {
      kind: 'ARTICLE', title: 'Bài thử', slug: 'bai-thu', excerpt: '',
      content: { type: 'doc', content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Nội dung bài viết.' }] },
        { type: 'image', attrs: { src: 'https://example.com/image-1.webp' } },
        { type: 'image', attrs: { src: 'https://example.com/image-2.webp' } },
      ] },
      featuredImageKey: null, status: 'PUBLISHED', categoryIds: ['category-1'], tagIds: [], relatedPostIds: [],
    } as never)).rejects.toThrow('Bài viết mới cần từ 3 đến 6 ảnh để xuất bản (hiện có 2 ảnh).');
  });

  it('saves ordered product intro posts with the first post as primary', async () => {
    const linked = [
      { id: 'post-main', title: 'Bài chính', kind: 'PRODUCT_INTRO', status: 'PUBLISHED', slug: null },
      { id: 'post-extra', title: 'Bài bổ sung', kind: 'PRODUCT_INTRO', status: 'PUBLISHED', slug: null },
    ];
    const tx = {
      productIntroPost: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue(linked.map((post, sortOrder) => ({ post, sortOrder }))),
      },
      product: { update: jest.fn() },
    };
    const prisma = {
      product: { findFirst: jest.fn().mockResolvedValueOnce({ id: 'product-1' }).mockResolvedValueOnce(null) },
      productIntroPost: { findMany: jest.fn().mockResolvedValue([]) },
      post: { findMany: jest.fn().mockResolvedValue(linked.map(({ id }) => ({ id }))) },
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) => callback(tx)),
    };
    const service = new PostService(prisma as never);

    await expect(service.linkProductIntroPosts('product-1', ['post-main', 'post-extra'])).resolves.toEqual({
      mainPost: linked[0],
      introPosts: linked,
    });
    expect(tx.productIntroPost.createMany).toHaveBeenCalledWith({ data: [
      { productId: 'product-1', postId: 'post-main', sortOrder: 0 },
      { productId: 'product-1', postId: 'post-extra', sortOrder: 1 },
    ] });
    expect(tx.product.update).toHaveBeenCalledWith({ where: { id: 'product-1' }, data: { mainPostId: 'post-main' } });
  });

  it('rejects duplicate product intro posts before writing', async () => {
    const prisma = { product: { findFirst: jest.fn() }, $transaction: jest.fn() };
    const service = new PostService(prisma as never);

    await expect(service.linkProductIntroPosts('product-1', ['post-1', 'post-1'])).rejects.toThrow('Danh sách bài giới thiệu không hợp lệ');
    expect(prisma.product.findFirst).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('searches products by name, slug, or SKU and caps results at ten', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new PostService({ product: { findMany } } as never);

    await expect(service.searchProductOptions('  RAM   DDR5  ')).resolves.toEqual([]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ OR: expect.arrayContaining([
        { name: { contains: 'RAM DDR5', mode: 'insensitive' } },
        { slug: { contains: 'RAM DDR5', mode: 'insensitive' } },
        { variants: { some: { deletedAt: null, sku: { contains: 'RAM DDR5', mode: 'insensitive' } } } },
      ]) }),
      take: 10,
    }));
  });

  it('does not query products for search terms shorter than two characters', async () => {
    const findMany = jest.fn();
    const service = new PostService({ product: { findMany } } as never);

    await expect(service.searchProductOptions('x')).resolves.toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('accepts safe imported post image storage keys when saving a draft', async () => {
    const content = {
      type: 'doc',
      content: [{ type: 'image', attrs: { src: 'posts/imported-wordpress/abc123.webp' } }],
    };
    const saved = { id: 'post-1', content };
    const tx = {
      post: {
        create: jest.fn().mockResolvedValue({ id: saved.id }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(saved),
      },
      postCategoryLink: { deleteMany: jest.fn() },
      postTagLink: { deleteMany: jest.fn() },
      postRelatedLink: { deleteMany: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) => callback(tx)),
    };
    const service = new PostService(prisma as never);

    await expect(service.save(undefined, {
      kind: 'PRODUCT_INTRO', title: '', content,
      status: 'DRAFT', categoryIds: [], tagIds: [], relatedPostIds: [],
    } as never)).resolves.toBe(saved);
  });

  it('rejects traversal in imported post image storage keys', async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PostService(prisma as never);

    await expect(service.save(undefined, {
      kind: 'PRODUCT_INTRO', title: '',
      content: { type: 'doc', content: [{ type: 'image', attrs: { src: 'posts/imported-wordpress/../secret.webp' } }] },
      status: 'DRAFT', categoryIds: [], tagIds: [], relatedPostIds: [],
    } as never)).rejects.toThrow('Nội dung có cấu trúc không được hỗ trợ');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('orders public tags by published article usage and omits the internal count', async () => {
    const prisma = {
      postTag: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'tag-b', name: 'Bài B', slug: 'bai-b', _count: { posts: 2 } },
          { id: 'tag-a', name: 'Bài A', slug: 'bai-a', _count: { posts: 4 } },
          { id: 'tag-c', name: 'Bài C', slug: 'bai-c', _count: { posts: 2 } },
        ]),
      },
    };
    const service = new PostService(prisma as never);

    await expect(service.listPublicTags()).resolves.toEqual([
      { id: 'tag-a', name: 'Bài A', slug: 'bai-a' },
      { id: 'tag-b', name: 'Bài B', slug: 'bai-b' },
      { id: 'tag-c', name: 'Bài C', slug: 'bai-c' },
    ]);
    expect(prisma.postTag.findMany).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: { name: 'asc' },
      where: expect.objectContaining({
        status: 'ACTIVE',
        deletedAt: null,
        posts: { some: { post: { kind: 'ARTICLE', status: 'PUBLISHED', deletedAt: null } } },
      }),
      include: {
        _count: {
          select: {
            posts: { where: { post: { kind: 'ARTICLE', status: 'PUBLISHED', deletedAt: null } } },
          },
        },
      },
    }));
  });
});
