import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import {
  BadRequestAppException,
  ConflictAppException,
  NotFoundAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import type { CategoryResponse } from './responses/category.response';

const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'san-pham',
  'bai-viet',
  'gio-hang',
  'thanh-toan',
  'dang-nhap',
  'dang-ky',
  'quen-mat-khau',
  'dat-lai-mat-khau',
  'tai-khoan',
  've-chung-toi',
  'tu-van',
  'dich-vu',
  'giai-phap-so',
  'chu-ki-so',
  'chu-ky-so',
  'hoa-don-dien-tu',
]);

@Injectable()
export class CategoryService {
  private readonly logger = new Logger(CategoryService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async validateSlugConflict(slug: string, currentCategoryId?: string) {
    const cleanSlug = slug.trim().toLowerCase();

    if (RESERVED_SLUGS.has(cleanSlug)) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        {
          field: 'slug',
          message: `Slug '${cleanSlug}' xung đột với đường dẫn hệ thống đã được bảo lưu`,
        },
      ]);
    }

    // 1. Conflict with other Category
    const catConflict = await this.prisma.category.findFirst({
      where: {
        slug: cleanSlug,
        id: currentCategoryId ? { not: currentCategoryId } : undefined,
        deletedAt: null,
      },
    });
    if (catConflict) {
      throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
    }

    // 2. Conflict with Product
    const prodConflict = await this.prisma.product.findFirst({
      where: { slug: cleanSlug, deletedAt: null },
    });
    if (prodConflict) {
      throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
    }

    // 3. Conflict with existing canonical SeoRoute
    const routeConflict = await this.prisma.seoRoute.findUnique({
      where: { path: `/${cleanSlug}/` },
    });
    if (
      routeConflict &&
      routeConflict.kind === 'CANONICAL' &&
      routeConflict.targetId !== currentCategoryId
    ) {
      throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
    }
  }

  // ======================================================
  // CREATE CATEGORY
  // ======================================================

  async create(data: CreateCategoryDto): Promise<CategoryResponse> {
    const cleanSlug = data.slug.trim().toLowerCase();
    await this.validateSlugConflict(cleanSlug);

    if (data.parentId) {
      const parent = await this.prisma.category.findFirst({
        where: { id: data.parentId, deletedAt: null },
      });
      if (!parent) {
        throw new NotFoundAppException(ErrorCode.CATEGORY_NOT_FOUND);
      }
    }

    this.logger.log(`Creating category: ${data.name} (${cleanSlug})`);

    return this.prisma.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: {
          name: data.name,
          slug: cleanSlug,
          parentId: data.parentId,
          status: data.status,
          sortOrder: data.sortOrder,
          seoTitle: data.seoTitle,
          seoDescription: data.seoDescription,
          description: data.description,
          imageStorageKey: data.imageStorageKey || null,
          imageAlt: data.imageAlt || null,
        },
      });

      await tx.seoRoute.upsert({
        where: { path: `/${cleanSlug}/` },
        update: {
          kind: 'CANONICAL',
          targetType: 'CATEGORY',
          targetId: category.id,
          targetPath: null,
        },
        create: {
          path: `/${cleanSlug}/`,
          kind: 'CANONICAL',
          targetType: 'CATEGORY',
          targetId: category.id,
        },
      });

      return category;
    });
  }

  // ======================================================
  // GET ALL CATEGORIES
  // ======================================================

  async findAll(): Promise<CategoryResponse[]> {
    return this.prisma.category.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async findNavigation(): Promise<CategoryResponse[]> {
    return this.prisma.category.findMany({
      where: { deletedAt: null, status: 'ACTIVE' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        parentId: true,
        status: true,
        sortOrder: true,
        imageStorageKey: true,
        imageAlt: true,
        seoTitle: true,
        seoDescription: true,
        description: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  // ======================================================
  // GET ONE CATEGORY
  // ======================================================

  async findOne(id: string): Promise<CategoryResponse> {
    const category = await this.prisma.category.findFirst({
      where: { id, deletedAt: null },
    });

    if (!category) {
      throw new NotFoundAppException(ErrorCode.CATEGORY_NOT_FOUND);
    }

    return category;
  }

  // ======================================================
  // UPDATE CATEGORY
  // ======================================================

  async update(id: string, data: UpdateCategoryDto): Promise<CategoryResponse> {
    const existing = await this.findOne(id);
    const cleanSlug = data.slug
      ? data.slug.trim().toLowerCase()
      : existing.slug;

    if (data.slug) {
      await this.validateSlugConflict(cleanSlug, id);
    }

    if (data.parentId !== undefined) {
      if (data.parentId === id) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'parentId',
            message: 'Danh mục không thể là cha của chính nó',
          },
        ]);
      }

      if (data.parentId) {
        let currentParent = await this.prisma.category.findUnique({
          where: { id: data.parentId },
        });

        while (currentParent) {
          if (currentParent.id === id) {
            throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
              {
                field: 'parentId',
                message: 'Không thể chọn danh mục con làm danh mục cha',
              },
            ]);
          }
          if (!currentParent.parentId) break;
          currentParent = await this.prisma.category.findUnique({
            where: { id: currentParent.parentId },
          });
        }
      }
    }

    this.logger.log(`Updating category id=${id}`);

    return this.prisma.$transaction(async (tx) => {
      const category = await tx.category.update({
        where: { id },
        data: {
          ...data,
          slug: cleanSlug,
          imageStorageKey:
            data.imageStorageKey !== undefined
              ? data.imageStorageKey || null
              : undefined,
          imageAlt:
            data.imageAlt !== undefined ? data.imageAlt || null : undefined,
        },
      });

      const oldSlug = existing.slug;
      const newSlug = cleanSlug;

      await tx.seoRoute.upsert({
        where: { path: `/${newSlug}/` },
        update: {
          kind: 'CANONICAL',
          targetType: 'CATEGORY',
          targetId: category.id,
          targetPath: null,
        },
        create: {
          path: `/${newSlug}/`,
          kind: 'CANONICAL',
          targetType: 'CATEGORY',
          targetId: category.id,
        },
      });

      if (oldSlug !== newSlug) {
        await tx.seoRoute.upsert({
          where: { path: `/${oldSlug}/` },
          update: {
            kind: 'REDIRECT',
            targetType: 'CATEGORY',
            targetPath: `/${newSlug}/`,
            targetId: category.id,
          },
          create: {
            path: `/${oldSlug}/`,
            kind: 'REDIRECT',
            targetType: 'CATEGORY',
            targetPath: `/${newSlug}/`,
            targetId: category.id,
          },
        });

        await tx.seoRoute.updateMany({
          where: {
            targetId: category.id,
            kind: 'REDIRECT',
            path: { not: `/${newSlug}/` },
          },
          data: {
            targetPath: `/${newSlug}/`,
          },
        });
      }

      return category;
    });
  }

  // ======================================================
  // REMOVE (SOFT-DELETE) CATEGORY
  // ======================================================

  async remove(id: string): Promise<CategoryResponse> {
    await this.findOne(id);

    this.logger.log(`Soft-deleting category id=${id}`);

    return this.prisma.category.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }
}
