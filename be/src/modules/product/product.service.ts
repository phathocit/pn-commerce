import { createHash } from 'node:crypto';
import { Injectable, Logger, HttpException, HttpStatus, BadRequestException } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  Prisma,
  ProductStatus,
  ProductCondition,
  PricingMode,
  InventoryMode,
} from 'src/../generated/prisma/client';
import {
  BadRequestAppException,
  ConflictAppException,
  NotFoundAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { calculateSalePrice, compareDiscountDepth, getActiveDiscount, getDiscountEndsAt, getEffectivePrice } from './product-pricing';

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

const MAX_PUBLIC_SPEC_FILTERS = 20;
// shortcut: cap the current OR-branch expansion at 256; replace it before supporting more mixed filters.
const MAX_MIXED_LEVEL_SPEC_FILTERS = 8;

const auditProductInclude = {
  brand: { select: { id: true, name: true } },
  productType: { select: { id: true, name: true } },
  categories: { include: { category: { select: { id: true, name: true } } } },
  images: { select: { storageKey: true, alt: true, sortOrder: true } },
  relatedProducts: {
    orderBy: { sortOrder: 'asc' },
    include: { relatedProduct: { select: { id: true, name: true } } },
  },
  variants: { where: { deletedAt: null }, include: { inventories: { select: { warehouseId: true, quantity: true, reservedQuantity: true } }, optionValues: { include: { value: { select: { value: true, option: { select: { name: true } } } } } } } },
} as const;

function normalizePublicSearchQuery(rawQuery: unknown): string {
  return typeof rawQuery === 'string' ? rawQuery.trim().replace(/\s+/g, ' ').slice(0, 100) : '';
}

function publicProductSearchWhere(query: string) {
  const terms = [...new Set(query.toLocaleLowerCase().split(' ').filter(Boolean))];
  return {
    OR: terms.flatMap((term) => [
      { name: { contains: term, mode: 'insensitive' as const } },
      { brand: { name: { contains: term, mode: 'insensitive' as const }, deletedAt: null } },
      { productType: { name: { contains: term, mode: 'insensitive' as const }, deletedAt: null } },
      { categories: { some: { category: { name: { contains: term, mode: 'insensitive' as const }, deletedAt: null } } } },
      { variants: { some: { status: 'ACTIVE' as const, deletedAt: null, sku: { contains: term, mode: 'insensitive' as const } } } },
    ]),
  };
}

function joinSql(parts: any[], separator: any) {
  return parts.slice(1).reduce((result, part) => Prisma.sql`${result}${separator}${part}`, parts[0] ?? Prisma.empty);
}

function productAuditSnapshot(product: any) {
  return {
    name: product.name, slug: product.slug, status: product.status, vatRate: product.vatRate,
    brand: product.brand?.name ?? null, productType: product.productType?.name ?? null,
    categories: (product.categories ?? []).map((item: any) => item.category?.name ?? item.categoryId),
    relatedProducts: (product.relatedProducts ?? []).map((item: any) => item.relatedProduct?.name ?? item.name ?? item.relatedProductId),
    images: (product.images ?? []).map((image: any) => ({ key: image.storageKey, alt: image.alt, order: image.sortOrder })),
    variants: (product.variants ?? []).map((variant: any) => ({
      sku: variant.sku, status: variant.status, price: variant.price == null ? null : Number(variant.price),
      discountType: variant.discountType, discountValue: variant.discountValue == null ? null : Number(variant.discountValue),
      salePrice: variant.salePrice == null ? null : Number(variant.salePrice),
      pricingMode: variant.pricingMode, inventoryMode: variant.inventoryMode, condition: variant.condition,
      options: (variant.optionValues ?? []).map((item: any) => `${item.value?.option?.name ?? ''}: ${item.value?.value ?? ''}`),
      inventory: (variant.inventories ?? []).map((item: any) => ({ warehouseId: item.warehouseId, quantity: item.quantity, reserved: item.reservedQuantity })),
    })),
  };
}

@Injectable()
export class ProductService {
  private readonly logger = new Logger(ProductService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async rankPublicProductSearchIds(query: string, options: { ids?: string[]; take?: number; skip?: number } = {}) {
    const terms = [...new Set(query.toLocaleLowerCase().split(' ').filter(Boolean))];
    if (!terms.length || options.ids?.length === 0) return [];

    const matchesTerm = (term: string) => {
      const pattern = `%${term}%`;
      return Prisma.sql`(
        p.name ILIKE ${pattern}
        OR EXISTS (SELECT 1 FROM brands b WHERE b.id = p.brand_id AND b.deleted_at IS NULL AND b.name ILIKE ${pattern})
        OR EXISTS (SELECT 1 FROM product_types pt WHERE pt.id = p.product_type_id AND pt.deleted_at IS NULL AND pt.name ILIKE ${pattern})
        OR EXISTS (
          SELECT 1 FROM product_categories pc JOIN categories c ON c.id = pc.category_id
          WHERE pc.product_id = p.id AND c.deleted_at IS NULL AND c.name ILIKE ${pattern}
        )
        OR EXISTS (
          SELECT 1 FROM product_variants pv
          WHERE pv.product_id = p.id AND pv.status = 'ACTIVE' AND pv.deleted_at IS NULL AND pv.sku ILIKE ${pattern}
        )
      )`;
    };
    const tokenScores = terms.map((term) => {
      const pattern = `%${term}%`;
      return Prisma.sql`GREATEST(
        CASE WHEN p.name ILIKE ${pattern} THEN 8 ELSE 0 END,
        CASE WHEN EXISTS (SELECT 1 FROM brands b WHERE b.id = p.brand_id AND b.deleted_at IS NULL AND b.name ILIKE ${pattern}) THEN 5 ELSE 0 END,
        CASE WHEN EXISTS (SELECT 1 FROM product_types pt WHERE pt.id = p.product_type_id AND pt.deleted_at IS NULL AND pt.name ILIKE ${pattern}) THEN 4 ELSE 0 END,
        CASE WHEN EXISTS (
          SELECT 1 FROM product_categories pc JOIN categories c ON c.id = pc.category_id
          WHERE pc.product_id = p.id AND c.deleted_at IS NULL AND c.name ILIKE ${pattern}
        ) THEN 3 ELSE 0 END,
        CASE WHEN EXISTS (
          SELECT 1 FROM product_variants pv
          WHERE pv.product_id = p.id AND pv.status = 'ACTIVE' AND pv.deleted_at IS NULL AND pv.sku ILIKE ${pattern}
        ) THEN 6 ELSE 0 END
      )`;
    });
    const relevance = Prisma.sql`(
      CASE WHEN EXISTS (
        SELECT 1 FROM product_variants pv
        WHERE pv.product_id = p.id AND pv.status = 'ACTIVE' AND pv.deleted_at IS NULL
          AND LOWER(pv.sku) = LOWER(${query})
      ) THEN 10000 ELSE 0 END
      + CASE WHEN p.name ILIKE ${`%${query}%`} THEN 1000 ELSE 0 END
      + ${joinSql(tokenScores, Prisma.sql` + `)}
    )`;
    const where = options.ids
      ? Prisma.sql`p.id IN (${Prisma.join(options.ids)})`
      : Prisma.sql`p.status = 'PUBLISHED' AND p.deleted_at IS NULL AND (${joinSql(terms.map(matchesTerm), Prisma.sql` OR `)})`;
    const pagination = options.take == null
      ? Prisma.empty
      : Prisma.sql`LIMIT ${options.take} OFFSET ${options.skip ?? 0}`;

    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT p.id
      FROM products p
      WHERE ${where}
      ORDER BY ${relevance} DESC, p.published_at DESC NULLS LAST, p.created_at DESC, p.id ASC
      ${pagination}
    `);
    return rows.map(({ id }) => id);
  }

  private async setRelatedProducts(
    tx: Prisma.TransactionClient,
    productId: string,
    relatedProductIds: string[],
  ) {
    if (relatedProductIds.includes(productId)) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        { field: 'relatedProductIds', message: 'Không thể chọn chính sản phẩm này.' },
      ]);
    }
    const existingProducts = relatedProductIds.length
      ? await tx.product.findMany({
          where: { id: { in: relatedProductIds }, deletedAt: null },
          select: { id: true },
        })
      : [];
    if (existingProducts.length !== relatedProductIds.length) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        { field: 'relatedProductIds', message: 'Có sản phẩm liên quan không tồn tại hoặc đã bị xóa.' },
      ]);
    }

    await tx.productRelatedProduct.deleteMany({ where: { productId } });
    if (relatedProductIds.length) {
      await tx.productRelatedProduct.createMany({
        data: relatedProductIds.map((relatedProductId, sortOrder) => ({
          productId,
          relatedProductId,
          sortOrder,
        })),
      });
    }
  }

  // ======================================================
  // VALIDATE PRODUCT & PUBLISH GUARD
  // ======================================================

  private async validateProduct(
    data: CreateProductDto | UpdateProductDto,
    existingProduct?: any,
  ) {
    if (data.slug) {
      const cleanSlug = data.slug.trim().toLowerCase();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'slug',
            message:
              'Slug chỉ được chứa chữ cái thường, số và dấu gạch ngang (-) không dấu',
          },
        ]);
      }
      if (RESERVED_SLUGS.has(cleanSlug)) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'slug',
            message: `Slug '${cleanSlug}' xung đột với đường dẫn hệ thống đã được bảo lưu`,
          },
        ]);
      }

      // Check collision with Category
      const catConflict = await this.prisma.category.findFirst({
        where: { slug: cleanSlug, deletedAt: null },
      });
      if (catConflict) {
        throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
      }

      // Check collision with existing SeoRoute (CANONICAL or REDIRECT)
      const routeConflict = await this.prisma.seoRoute.findUnique({
        where: { path: `/${cleanSlug}/` },
      });
      if (
        routeConflict &&
        (routeConflict.kind === 'REDIRECT' ||
          (routeConflict.kind === 'CANONICAL' &&
            routeConflict.targetId !== existingProduct?.id))
      ) {
        throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
      }
    }

    const targetStatus =
      data.status ?? existingProduct?.status ?? ProductStatus.DRAFT;

    if (targetStatus === ProductStatus.PUBLISHED) {
      if (existingProduct?.status !== ProductStatus.PUBLISHED) {
        const imageKeys = (data.images ?? existingProduct?.images ?? [])
          .map((image: any) => image.url ?? image.storageKey)
          .filter((key: unknown): key is string => typeof key === 'string' && key.length > 0);
        const imageCount = new Set(imageKeys).size;
        if (imageCount < 3 || imageCount > 6) {
          throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
            {
              field: 'images',
              message: `Sản phẩm mới cần từ 3 đến 6 ảnh để xuất bản (hiện có ${imageCount} ảnh).`,
            },
          ]);
        }
      }

      const variants = data.variants ?? existingProduct?.variants ?? [];
      if (!variants || variants.length === 0) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'variants',
            message:
              'Sản phẩm xuất bản (PUBLISHED) bắt buộc phải có ít nhất 1 phiên bản (Variant)',
          },
        ]);
      }

      const defaultVariants = variants.filter((v: any) => v.isDefault);
      if (defaultVariants.length !== 1) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'variants',
            message: 'Sản phẩm phải có đúng một (1) phiên bản mặc định',
          },
        ]);
      }

      for (const v of variants) {
        if (v.pricingMode === PricingMode.FIXED) {
          const numPrice = v.price != null ? Number(v.price) : 0;
          if (isNaN(numPrice) || numPrice <= 0) {
            throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
              {
                field: 'price',
                message: `Phiên bản ${v.sku || 'mặc định'} có giá FIXED bắt buộc phải có giá lớn hơn 0`,
              },
            ]);
          }
        } else if (v.pricingMode === PricingMode.CONTACT) {
          if (v.price !== null && v.price !== undefined) {
            throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
              {
                field: 'price',
                message: `Phiên bản ${v.sku || 'mặc định'} chọn giá LIÊN HỆ (CONTACT) bắt buộc giá phải là null, không chấp nhận 0 hoặc giá âm`,
              },
            ]);
          }
        }

        if (v.inventoryMode === InventoryMode.TRACKED) {
          const qty = Number(v.quantity ?? 0);
          const resQty = Number(v.reservedQuantity ?? 0);
          if (qty < 0 || isNaN(qty)) {
            throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
              {
                field: 'quantity',
                message:
                  'Số lượng tồn kho (quantity) của TRACKED không được âm',
              },
            ]);
          }
          if (resQty < 0 || isNaN(resQty)) {
            throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
              {
                field: 'reservedQuantity',
                message: 'Số lượng đặt trước (reservedQuantity) không được âm',
              },
            ]);
          }
          if (resQty > qty) {
            throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
              {
                field: 'reservedQuantity',
                message:
                  'Số lượng đặt trước (reservedQuantity) không được lớn hơn số lượng tồn kho (quantity)',
              },
            ]);
          }
        }
      }

      // Check variant option duplicate combinations
      const signatures: string[] = [];
      for (const v of variants) {
        if (v.optionValues && v.optionValues.length > 0) {
          const sig = v.optionValues
            .map(
              (ov: any) =>
                `${ov.optionName?.trim().toLowerCase()}:${ov.value?.trim().toLowerCase()}`,
            )
            .sort()
            .join('|');
          if (sig) {
            if (signatures.includes(sig)) {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'variants',
                  message:
                    'Không được phép có hai phiên bản trùng tổ hợp tùy chọn (option)',
                },
              ]);
            }
            signatures.push(sig);
          }
        }
      }
    }

    // Option <-> Specification Link Validation
    const linkedDefinitionIds = new Set<string>();
    const currentProductTypeId =
      data.productTypeId !== undefined
        ? data.productTypeId
        : existingProduct?.productTypeId;
    const optionsToValidate: any[] =
      data.options || existingProduct?.options || [];

    if (optionsToValidate.length > 0) {
      for (const opt of optionsToValidate) {
        if (opt.specificationDefinitionId) {
          if (linkedDefinitionIds.has(opt.specificationDefinitionId)) {
            if (data.options) {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'options',
                  message: `Định nghĩa thông số kỹ thuật (ID: ${opt.specificationDefinitionId}) chỉ được liên kết với tối đa một Option.`,
                },
              ]);
            }
          }
          linkedDefinitionIds.add(opt.specificationDefinitionId);

          if (data.options) {
            const def = await this.prisma.specificationDefinition.findUnique({
              where: { id: opt.specificationDefinitionId },
              include: { group: true, options: true },
            });
            if (!def) {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'options',
                  message: `Không tìm thấy định nghĩa thông số (ID: ${opt.specificationDefinitionId})`,
                },
              ]);
            }
            if (def.group.productTypeId !== currentProductTypeId) {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'options',
                  message: `Định nghĩa thông số '${def.label}' không thuộc Loại sản phẩm hiện tại.`,
                },
              ]);
            }
            if (def.dataType !== 'SELECT' && def.dataType !== 'NUMBER') {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'options',
                  message: `Chỉ hỗ trợ liên kết Option với thông số kiểu SELECT hoặc NUMBER.`,
                },
              ]);
            }

            for (const val of opt.values) {
              const isComplex = typeof val === 'object' && val !== null;
              if (def.dataType === 'SELECT') {
                const specOptId = isComplex ? val.specificationOptionId : null;
                if (!specOptId) {
                  throw new BadRequestAppException(
                    ErrorCode.SYS_VALIDATION_ERROR,
                    [
                      {
                        field: 'options',
                        message: `Thiếu ánh xạ SpecificationOptionId cho giá trị '${isComplex ? val.value : val}' của Option '${opt.name}' (kiểu SELECT).`,
                      },
                    ],
                  );
                }
                const validOpt = def.options.find((o) => o.id === specOptId);
                if (!validOpt) {
                  throw new BadRequestAppException(
                    ErrorCode.SYS_VALIDATION_ERROR,
                    [
                      {
                        field: 'options',
                        message: `SpecificationOptionId '${specOptId}' không thuộc định nghĩa '${def.label}'.`,
                      },
                    ],
                  );
                }
              } else if (def.dataType === 'NUMBER') {
                const numVal = isComplex ? val.specificationValueNumber : null;
                if (numVal === null || numVal === undefined || numVal === '') {
                  throw new BadRequestAppException(
                    ErrorCode.SYS_VALIDATION_ERROR,
                    [
                      {
                        field: 'options',
                        message: `Thiếu ánh xạ số cho giá trị '${isComplex ? val.value : val}' của Option '${opt.name}' (kiểu NUMBER).`,
                      },
                    ],
                  );
                }
                if (isNaN(Number(numVal))) {
                  throw new BadRequestAppException(
                    ErrorCode.SYS_VALIDATION_ERROR,
                    [
                      {
                        field: 'options',
                        message: `Giá trị ánh xạ '${numVal}' không phải là số hợp lệ.`,
                      },
                    ],
                  );
                }
              }
            }
          }
        }
      }

      if (data.specifications) {
        for (const spec of data.specifications) {
          if (linkedDefinitionIds.has(spec.specificationDefinitionId)) {
            throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
              {
                field: 'specifications',
                message: `Thông số chung '${spec.specificationDefinitionId}' đã được liên kết với Option. Vui lòng không nhập trực tiếp.`,
              },
            ]);
          }
        }
      }

      if (data.variants) {
        for (const variant of data.variants) {
          if (variant.specifications && variant.specifications.length > 0) {
            for (const spec of variant.specifications) {
              if (linkedDefinitionIds.has(spec.specificationDefinitionId)) {
                throw new BadRequestAppException(
                  ErrorCode.SYS_VALIDATION_ERROR,
                  [
                    {
                      field: 'variants',
                      message: `Thông số phiên bản '${spec.specificationDefinitionId}' đã được liên kết với Option. Việc đồng bộ sẽ diễn ra tự động, không nhập trực tiếp.`,
                    },
                  ],
                );
              }
            }
          }
        }
      }

      const existingLinkedDefinitionIds = new Set<string>(
        existingProduct?.options
          ?.map((o: any) => o.specificationDefinitionId)
          .filter(Boolean) || [],
      );

      const newlyLinkedDefinitionIds = Array.from(linkedDefinitionIds).filter(
        (id) => !existingLinkedDefinitionIds.has(id),
      );

      if (newlyLinkedDefinitionIds.length > 0 && existingProduct?.variants) {
        const existingVariantsMap = new Map<string, any>();
        for (const v of existingProduct.variants) {
          existingVariantsMap.set(v.id, v);
        }

        const variantsToCheck = data.variants || existingProduct.variants || [];
        for (const variant of variantsToCheck) {
          if (variant.id && existingVariantsMap.has(variant.id)) {
            const existingV = existingVariantsMap.get(variant.id);
            const existingSpecs: any[] = existingV.specifications || [];

            for (const defId of newlyLinkedDefinitionIds) {
              const existingSpec = existingSpecs.find(
                (s: any) => s.specificationDefinitionId === defId,
              );
              if (!existingSpec) {
                continue;
              }

              const opt = optionsToValidate.find(
                (o: any) => o.specificationDefinitionId === defId,
              );
              if (!opt) continue;

              const ov = variant.optionValues?.find(
                (oVal: any) =>
                  oVal.optionName?.trim().toLowerCase() ===
                  opt.name?.trim().toLowerCase(),
              );

              let isConflict = false;
              if (!ov) {
                isConflict = true;
              } else {
                const valDef = opt.values?.find((v: any) => {
                  const vStr =
                    typeof v === 'object' && v !== null ? v.value : v;
                  return (
                    vStr?.trim().toLowerCase() ===
                    ov.value?.trim().toLowerCase()
                  );
                });

                if (!valDef) {
                  isConflict = true;
                } else {
                  const isComplex =
                    typeof valDef === 'object' && valDef !== null;
                  const mappedOptId = isComplex
                    ? valDef.specificationOptionId
                    : null;
                  const mappedNum = isComplex
                    ? valDef.specificationValueNumber
                    : null;

                  if (mappedOptId) {
                    if (existingSpec.specificationOptionId !== mappedOptId) {
                      isConflict = true;
                    }
                  } else if (
                    mappedNum !== null &&
                    mappedNum !== undefined &&
                    mappedNum !== ''
                  ) {
                    if (
                      Number(existingSpec.valueNumber) !== Number(mappedNum)
                    ) {
                      isConflict = true;
                    }
                  } else {
                    isConflict = true;
                  }
                }
              }

              if (isConflict) {
                throw new BadRequestAppException(
                  ErrorCode.SYS_VALIDATION_ERROR,
                  [
                    {
                      field: 'variants',
                      message: `Xung đột thông số: Định nghĩa '${defId}' của phiên bản đã có giá trị trong DB khác với giá trị ánh xạ từ Option khi bật liên kết. Vui lòng kiểm tra lại.`,
                    },
                  ],
                );
              }
            }
          }
        }
      }
    }
  }

  // ======================================================
  // CREATE PRODUCT (ADMIN)
  // ======================================================

  async create(data: CreateProductDto, actorId?: string) {
    const slug = data.slug.trim().toLowerCase();
    const existing = await this.prisma.product.findFirst({
      where: { slug, deletedAt: null },
    });
    if (existing) {
      throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
    }

    await this.validateProduct(data);
    this.logger.log(`Creating product: ${data.name} (${slug})`);

    return this.prisma.$transaction(async (tx) => {
      let warehouse = await tx.warehouse.findFirst();
      if (!warehouse) {
        warehouse = await tx.warehouse.create({
          data: { name: 'Kho mặc định' },
        });
      }

      const product = await tx.product.create({
        data: {
          name: data.name,
          slug,
          status: data.status,
          publishedAt: data.status === ProductStatus.PUBLISHED ? new Date() : null,
          description: data.description ?? null,
          shortDescription: data.shortDescription ?? null,
          seoTitle: data.seoTitle ?? null,
          seoDescription: data.seoDescription ?? null,
          vatRate: data.vatRate ?? 10,
          brandId: data.brandId || null,
          productTypeId: data.productTypeId || null,
        },
      });

      await this.setRelatedProducts(tx, product.id, data.relatedProductIds ?? []);

      if (data.categoryIds && data.categoryIds.length > 0) {
        await tx.productCategory.createMany({
          data: data.categoryIds.map((categoryId) => ({
            productId: product.id,
            categoryId,
          })),
        });
      }

      if (data.images && data.images.length > 0) {
        await tx.productImage.createMany({
          data: data.images.map((img, idx) => ({
            productId: product.id,
            storageKey: img.url,
            alt: img.alt || null,
            sortOrder: img.sortOrder ?? idx,
          })),
        });
      }

      if (data.specifications && data.specifications.length > 0) {
        await tx.productSpecification.createMany({
          data: data.specifications.map((s) => ({
            productId: product.id,
            specificationDefinitionId: s.specificationDefinitionId,
            valueText: s.valueText || null,
            valueNumber:
              s.valueNumber != null && s.valueNumber !== ''
                ? Number(s.valueNumber)
                : null,
            valueBoolean: s.valueBoolean ?? null,
            specificationOptionId: s.specificationOptionId || null,
          })),
        });
      }

      const optionValueMap = new Map<
        string,
        { id: string; opt: any; val: any }
      >();
      const linkedDefinitionIds = new Set<string>();

      if (data.options && data.options.length > 0) {
        for (let i = 0; i < data.options.length; i++) {
          const opt = data.options[i];
          if (opt.specificationDefinitionId) {
            linkedDefinitionIds.add(opt.specificationDefinitionId);
          }
          const createdOpt = await tx.productOption.create({
            data: {
              productId: product.id,
              name: opt.name,
              sortOrder: i,
              specificationDefinitionId: opt.specificationDefinitionId || null,
            },
          });

          for (let j = 0; j < opt.values.length; j++) {
            const valRaw = opt.values[j];
            const isComplex = typeof valRaw === 'object' && valRaw !== null;
            const valueStr = isComplex ? (valRaw as any).value : valRaw;
            const specOptId = isComplex
              ? (valRaw as any).specificationOptionId
              : null;
            const specValNum = isComplex
              ? (valRaw as any).specificationValueNumber
              : null;

            const createdVal = await tx.productOptionValue.create({
              data: {
                optionId: createdOpt.id,
                value: valueStr,
                sortOrder: j,
                specificationOptionId: specOptId || null,
                specificationValueNumber:
                  specValNum != null && specValNum !== ''
                    ? Number(specValNum)
                    : null,
              },
            });
            optionValueMap.set(
              `${opt.name.trim().toLowerCase()}:::${valueStr.trim().toLowerCase()}`,
              { id: createdVal.id, opt: createdOpt, val: createdVal },
            );
          }
        }
      }

      if (data.variants && data.variants.length > 0) {
        for (const v of data.variants) {
          const isFixed = v.pricingMode === PricingMode.FIXED;
          const createdVariant = await tx.productVariant.create({
            data: {
              productId: product.id,
              sku: v.sku?.trim() || null,
              pricingMode: v.pricingMode,
              price:
                isFixed && v.price != null && Number(v.price) > 0
                  ? Number(v.price)
                  : null,
              condition: v.condition,
              conditionNote: v.conditionNote || null,
              status: v.status as any,
              inventoryMode: v.inventoryMode,
              shippingWeightGrams: v.shippingWeightGrams ?? null,
              shippingLengthCm: v.shippingLengthCm ?? null,
              shippingWidthCm: v.shippingWidthCm ?? null,
              shippingHeightCm: v.shippingHeightCm ?? null,
              isDefault: v.isDefault,
            },
          });

          await tx.inventory.create({
            data: {
              variantId: createdVariant.id,
              warehouseId: warehouse.id,
              quantity: v.quantity ?? 0,
              reservedQuantity: 0,
            },
          });
          if ((v.quantity ?? 0) > 0) await tx.stockMovement.create({ data: {
            type: 'IMPORT', quantity: v.quantity!, referenceType: 'MANUAL_ADJUSTMENT', note: 'Tồn kho ban đầu khi tạo sản phẩm',
            variantId: createdVariant.id, warehouseId: warehouse.id, createdById: actorId ?? null,
            quantityBefore: 0, quantityAfter: v.quantity!, reservedBefore: 0, reservedAfter: 0,
          } });

          const autoVariantSpecs: any[] = [];
          if (v.optionValues && v.optionValues.length > 0) {
            for (const ov of v.optionValues) {
              const key = `${ov.optionName.trim().toLowerCase()}:::${ov.value.trim().toLowerCase()}`;
              const valueData = optionValueMap.get(key);
              if (valueData) {
                await tx.variantOptionValue.create({
                  data: {
                    variantId: createdVariant.id,
                    valueId: valueData.id,
                  },
                });

                if (valueData.opt.specificationDefinitionId) {
                  autoVariantSpecs.push({
                    variantId: createdVariant.id,
                    specificationDefinitionId:
                      valueData.opt.specificationDefinitionId,
                    specificationOptionId:
                      valueData.val.specificationOptionId || null,
                    valueNumber:
                      valueData.val.specificationValueNumber != null
                        ? Number(valueData.val.specificationValueNumber)
                        : null,
                  });
                }
              }
            }
          }

          const filteredSpecs =
            v.specifications?.filter(
              (vs) => !linkedDefinitionIds.has(vs.specificationDefinitionId),
            ) || [];
          const allVariantSpecs = [
            ...filteredSpecs.map((vs) => ({
              variantId: createdVariant.id,
              specificationDefinitionId: vs.specificationDefinitionId,
              valueText: vs.valueText || null,
              valueNumber:
                vs.valueNumber != null && vs.valueNumber !== ''
                  ? Number(vs.valueNumber)
                  : null,
              valueBoolean: vs.valueBoolean ?? null,
              specificationOptionId: vs.specificationOptionId || null,
            })),
            ...autoVariantSpecs,
          ];

          if (allVariantSpecs.length > 0) {
            await tx.variantSpecification.createMany({
              data: allVariantSpecs,
            });
          }
        }
      }

      if (data.status === ProductStatus.PUBLISHED) {
        await tx.seoRoute.upsert({
          where: { path: `/${slug}/` },
          update: {
            kind: 'CANONICAL',
            targetType: 'PRODUCT',
            targetId: product.id,
            targetPath: null,
          },
          create: {
            path: `/${slug}/`,
            kind: 'CANONICAL',
            targetType: 'PRODUCT',
            targetId: product.id,
          },
        });
      }

      if (actorId) {
        const auditProduct = await tx.product.findUnique({ where: { id: product.id }, include: auditProductInclude });
        await tx.auditLog.create({ data: { userId: actorId, action: 'PRODUCT_CREATED', resourceType: 'PRODUCT', resourceId: product.id,
          after: auditProduct ? productAuditSnapshot(auditProduct) : { name: product.name, slug: product.slug, status: product.status } } });
      }

      return product;
    });
  }

  // ======================================================
  // PUBLIC CATALOG QUERY
  // ======================================================

  async findNewestPublic() {
    const products = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        deletedAt: null,
        variants: {
          some: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        },
      },
      orderBy: [
        { publishedAt: 'desc' },
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      take: 10,
      include: {
        brand: true,
        productType: true,
        categories: { include: { category: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: {
          where: { status: 'ACTIVE', deletedAt: null },
          include: {
            inventories: { select: { quantity: true, reservedQuantity: true } },
            optionValues: {
              include: {
                value: { include: { option: { select: { name: true } } } },
              },
            },
            specifications: {
              include: {
                definition: true,
                selectOption: true,
              },
            },
          },
        },
        specifications: {
          include: {
            definition: true,
            selectOption: true,
          },
        },
      },
    });

    return this.withReviewSummaries(products);
  }

  async findBestSellingPublic() {
    const rows = await this.prisma.$queryRaw<Array<{ productId: string; quantity: number }>>(Prisma.sql`
      SELECT p.id AS "productId", SUM(oi.quantity)::int AS quantity
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN products p ON p.id = oi.product_snapshot->>'productId'
      WHERE o.status = 'COMPLETED'
        AND p.status = 'PUBLISHED'
        AND p.deleted_at IS NULL
      GROUP BY p.id
      ORDER BY quantity DESC, p.id ASC
      LIMIT 10`);
    const productIds = rows.map(({ productId }) => productId);
    if (!productIds.length) return [];

    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      include: {
        brand: true,
        productType: true,
        categories: { include: { category: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: {
          where: { status: 'ACTIVE', deletedAt: null },
          include: {
            inventories: { select: { quantity: true, reservedQuantity: true } },
            optionValues: {
              include: { value: { include: { option: { select: { name: true } } } } },
            },
            specifications: { include: { definition: true, selectOption: true } },
          },
        },
        specifications: { include: { definition: true, selectOption: true } },
      },
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    const quantityByProductId = new Map(rows.map(({ productId, quantity }) => [productId, quantity]));
    return this.withReviewSummaries(productIds.flatMap((id) => {
      const product = byId.get(id);
      return product ? [{ ...product, soldQuantity: quantityByProductId.get(id) ?? 0 }] : [];
    }));
  }

  async findOnSalePublic(scheduleType: 'DATE_RANGE' | 'DAILY_WINDOW' = 'DATE_RANGE') {
    const now = new Date();
    const discounts = await this.prisma.productDiscount.findMany({
      where: {
        status: 'ACTIVE', scheduleType, startAt: { lte: now }, OR: [{ endAt: null }, { endAt: { gt: now } }],
        variant: { status: 'ACTIVE', deletedAt: null, pricingMode: PricingMode.FIXED, price: { not: null }, product: { status: ProductStatus.PUBLISHED, deletedAt: null } },
      },
      include: { variant: { select: { productId: true, price: true, product: { select: { publishedAt: true, createdAt: true } } } } },
    });
    const activeByVariant = new Map<string, { productId: string; variantId: string; price: number; salePrice: number; publishedAt: Date | null; createdAt: Date; startAt: Date }>();
    for (const discount of discounts) {
      if (!getActiveDiscount([discount], now)) continue;
      const price = Number(discount.variant.price);
      const salePrice = calculateSalePrice(price, discount.discountType, discount.discountValue);
      if (salePrice == null) continue;
      const product = discount.variant.product;
      const previous = activeByVariant.get(discount.variantId);
      const discountDepth = previous ? compareDiscountDepth({ price, salePrice }, previous) : -1;
      if (!previous || discountDepth < 0 || (discountDepth === 0 && discount.startAt > previous.startAt)) {
        activeByVariant.set(discount.variantId, { productId: discount.variant.productId, variantId: discount.variantId, price, salePrice, ...product, startAt: discount.startAt });
      }
    }
    const featuredVariants = [...activeByVariant.values()]
      .sort((a, b) => compareDiscountDepth(a, b)
        || (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)
        || b.createdAt.getTime() - a.createdAt.getTime());
    const productIds = [...new Set(featuredVariants.map(({ productId }) => productId))];

    if (!productIds.length) return [];

    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      include: {
        brand: true,
        productType: true,
        categories: { include: { category: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: {
          where: { status: 'ACTIVE', deletedAt: null },
          include: {
            inventories: { select: { quantity: true, reservedQuantity: true } },
            optionValues: {
              include: { value: { include: { option: { select: { name: true } } } } },
            },
            specifications: { include: { definition: true, selectOption: true } },
          },
        },
        specifications: { include: { definition: true, selectOption: true } },
      },
    });

    const byId = new Map(products.map((product) => [product.id, product]));
    const pricedProducts = await this.withReviewSummaries(productIds.flatMap((id) => {
      const product = byId.get(id);
      return product ? [product] : [];
    }));
    const pricedById = new Map(pricedProducts.map((product) => [product.id, product]));
    return featuredVariants.flatMap(({ productId, variantId }) => {
      const product = pricedById.get(productId);
      return product ? [{ ...product, featuredVariantId: variantId }] : [];
    });
  }

  private async withReviewSummaries<T extends { id: string; variants?: any[] }>(products: T[]) {
    const summaries = products.length
      ? await this.prisma.productReview.groupBy({
          by: ['productId'],
          where: { productId: { in: products.map(({ id }) => id) }, isVisible: true },
          _avg: { rating: true },
          _count: { _all: true },
        })
      : [];
    const byProductId = new Map(summaries.map((summary) => [summary.productId, {
      averageRating: summary._avg.rating ?? 0,
      total: summary._count._all,
    }]));

    const pricedProducts = await this.withPublicPricesMany(products);
    return pricedProducts.map((product) => ({
      ...product,
      reviewSummary: byProductId.get(product.id) ?? { averageRating: 0, total: 0 },
    }));
  }

  private async withPublicPricesMany<T extends { variants?: any[] }>(products: T[]): Promise<T[]> {
    const variantIds = products.flatMap((product) => Array.isArray(product.variants) ? product.variants.map((variant) => variant.id) : []).filter(Boolean);
    const now = new Date();
    const discounts = variantIds.length ? await this.prisma.productDiscount.findMany({
      where: { variantId: { in: variantIds }, status: 'ACTIVE', startAt: { lte: now }, OR: [{ endAt: null }, { endAt: { gt: now } }] },
    }) : [];
    const discountsByVariant = new Map<string, typeof discounts>();
    for (const discount of discounts) {
      const list = discountsByVariant.get(discount.variantId) ?? [];
      list.push(discount);
      discountsByVariant.set(discount.variantId, list);
    }
    return products.map((product) => !Array.isArray(product.variants) ? product : ({
      ...product,
      variants: product.variants.map((variant) => {
        const activeDiscount = getActiveDiscount(discountsByVariant.get(variant.id) ?? [], now);
        const effectivePrice = getEffectivePrice({ ...variant, discounts: discountsByVariant.get(variant.id) ?? [] }, now);
        const originalPrice = variant.price == null ? null : Number(variant.price);
        const isDiscounted = effectivePrice !== null && originalPrice !== null && effectivePrice < originalPrice;
        const { inventories, ...publicVariant } = variant;
        return {
          ...publicVariant,
          availableQuantity: variant.inventoryMode === 'TRACKED'
            ? (inventories ?? []).reduce((sum: number, inventory: { quantity: number; reservedQuantity?: number }) => sum + Math.max(0, inventory.quantity - (inventory.reservedQuantity ?? 0)), 0)
            : null,
          price: effectivePrice,
          comparePrice: isDiscounted ? originalPrice : null,
          promotionEndsAt: isDiscounted && activeDiscount ? getDiscountEndsAt(activeDiscount, now) : null,
        };
      }),
    }));
  }

  private async withPublicPrices<T extends { variants?: any[] }>(product: T): Promise<T> {
    return (await this.withPublicPricesMany([product]))[0];
  }

  async findAllPublic(query: any) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const baseWhere: any = { status: ProductStatus.PUBLISHED, deletedAt: null };
    const andConditions: any[] = [];

    const searchQuery = normalizePublicSearchQuery(query.q);
    if (searchQuery) {
      andConditions.push(publicProductSearchWhere(searchQuery));
    }

    let matchedCategoryIds: string[] = [];
    if (query.category) {
      const targetCategory = await this.prisma.category.findFirst({
        where: { slug: query.category, deletedAt: null },
        select: { id: true },
      });

      if (targetCategory) {
        const allCategories = await this.prisma.category.findMany({
          where: { deletedAt: null },
          select: { id: true, parentId: true },
        });

        const categoryIdSet = new Set<string>([targetCategory.id]);
        let added = true;
        while (added) {
          added = false;
          for (const cat of allCategories) {
            if (
              cat.parentId &&
              categoryIdSet.has(cat.parentId) &&
              !categoryIdSet.has(cat.id)
            ) {
              categoryIdSet.add(cat.id);
              added = true;
            }
          }
        }
        matchedCategoryIds = Array.from(categoryIdSet);

        andConditions.push({
          categories: {
            some: {
              categoryId: { in: matchedCategoryIds },
            },
          },
        });
      } else {
        andConditions.push({ id: '__NON_EXISTING__' });
      }
    }

    const brandSlugs = typeof query.brand === 'string'
      ? [...new Set(query.brand.split(',').map((slug: string) => slug.trim()).filter(Boolean))]
      : [];
    if (brandSlugs.length) {
      andConditions.push({
        brand: {
          slug: { in: brandSlugs },
          deletedAt: null,
        },
      });
    }

    if (Array.isArray(query.productTypes) && query.productTypes.length) {
      andConditions.push({
        productType: {
          slug: { in: query.productTypes },
          deletedAt: null,
        },
      });
    } else if (query.productType) {
      andConditions.push({
        productType: {
          OR: [{ slug: query.productType }, { id: query.productType }],
          deletedAt: null,
        },
      });
    }

    // Build variant condition ensuring the SAME active variant matches price and variant specs
    const variantCondition: any[] = [{ status: 'ACTIVE', deletedAt: null }];

    const minPrice = query.minPrice != null && Number.isFinite(Number(query.minPrice)) ? Number(query.minPrice) : null;
    const maxPrice = query.maxPrice != null && Number.isFinite(Number(query.maxPrice)) ? Number(query.maxPrice) : null;
    if (minPrice != null || maxPrice != null) {
      variantCondition.push({ id: { in: await this.findVariantIdsByPriceRange(minPrice, maxPrice) } });
    }

    // Process spec_<key> filter params
    const specEntries: [string, string[]][] = [];
    const mixedLevelSpecFilters: any[] = [];
    for (const [k, v] of Object.entries(query)) {
      if (k.startsWith('spec_') && v) {
        const specKey = k.replace(/^spec_/, '');
        const values = String(v)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (values.length > 0) {
          specEntries.push([specKey, values]);
        }
      }
    }

    const specRangeEntries = Object.entries(query)
      .filter(([key, value]) => key.startsWith('specRange_') && value)
      .map(([key, value]) => {
        const [min, max] = String(value).split(',');
        return [key.slice('specRange_'.length), {
          gte: min && Number.isFinite(Number(min)) ? Number(min) : undefined,
          lte: max && Number.isFinite(Number(max)) ? Number(max) : undefined,
        }] as const;
      })
      .filter(([, range]) => range.gte !== undefined || range.lte !== undefined);

    if (specEntries.length + specRangeEntries.length > MAX_PUBLIC_SPEC_FILTERS) {
      throw new BadRequestException('Vượt quá số lượng bộ lọc thông số cho phép.');
    }

    if (specEntries.length > 0 || specRangeEntries.length > 0) {
      const defs = await this.prisma.specificationDefinition.findMany({
        where: {
          key: { in: [...specEntries.map(([k]) => k), ...specRangeEntries.map(([k]) => k)] },
          ...(query.productType
            ? {
                group: {
                  productType: {
                    OR: [
                      { slug: query.productType },
                      { id: query.productType },
                    ],
                  },
                },
              }
            : {}),
        },
        include: {
          _count: {
            select: {
              productSpecifications: true,
              variantSpecifications: true,
            },
          },
        },
      });
      const defMap = new Map(defs.map((d) => [d.key, d]));

      for (const [specKey, range] of specRangeEntries) {
        const def = defMap.get(specKey);
        if (!def || def.dataType !== 'NUMBER') {
          variantCondition.push({ id: 'non_existent_definition' });
          continue;
        }
        const specFilter = {
          specificationDefinitionId: def.id,
          valueNumber: range,
        };
        const isVariantSpec = def._count.variantSpecifications > 0;
        const isProductSpec = def._count.productSpecifications > 0;
        if (isVariantSpec && isProductSpec) mixedLevelSpecFilters.push(specFilter);
        else if (isVariantSpec) variantCondition.push({ specifications: { some: specFilter } });
        else if (isProductSpec) andConditions.push({ specifications: { some: specFilter } });
        else variantCondition.push({ specifications: { some: specFilter } });
      }

      for (const [specKey, values] of specEntries) {
        const def = defMap.get(specKey);
        if (!def) {
          variantCondition.push({ id: 'non_existent_definition' });
          continue;
        }

        const isVariantSpec = def._count.variantSpecifications > 0;
        const isProductSpec = def._count.productSpecifications > 0;

        const specValueConditions: any[] = [
          { selectOption: { value: { in: values } } },
          { valueText: { in: values } },
        ];
        if (def.dataType === 'NUMBER') {
          const numbers = values.map(Number).filter(Number.isFinite);
          if (numbers.length > 0) {
            specValueConditions.push({ valueNumber: { in: numbers } });
          }
        } else if (def.dataType === 'BOOLEAN') {
          const booleans = values
            .map((value) => value.toLowerCase())
            .filter((value) => value === 'true' || value === 'false')
            .map((value) => value === 'true');
          if (booleans.length > 0) {
            specValueConditions.push({ valueBoolean: { in: booleans } });
          }
        }

        const specFilter = {
          specificationDefinitionId: def.id,
          OR: specValueConditions,
        };

        if (isVariantSpec && isProductSpec) {
          mixedLevelSpecFilters.push(specFilter);
        } else if (isVariantSpec) {
          variantCondition.push({
            specifications: {
              some: specFilter,
            },
          });
        } else if (isProductSpec) {
          andConditions.push({
            specifications: {
              some: specFilter,
            },
          });
        } else {
          variantCondition.push({
            specifications: {
              some: specFilter,
            },
          });
        }
      }
    }

    if (mixedLevelSpecFilters.length > MAX_MIXED_LEVEL_SPEC_FILTERS) {
      throw new BadRequestException('Vượt quá số lượng bộ lọc thông số cho phép.');
    }

    // Keep variant constraints on one variant while allowing specs stored at either level.
    const mixedSpecBranches = mixedLevelSpecFilters.reduce<
      Array<{ product: any[]; variant: any[] }>
    >(
      (branches, specFilter) =>
        branches.flatMap((branch) => [
          { product: [...branch.product, specFilter], variant: branch.variant },
          { product: branch.product, variant: [...branch.variant, specFilter] },
        ]),
      [{ product: [], variant: [] }],
    );
    const variantConditionsForBranch = (specFilters: any[]) => ({
      variants: {
        some: {
          AND: [
            ...variantCondition,
            ...specFilters.map((specFilter) => ({ specifications: { some: specFilter } })),
          ],
        },
      },
    });

    if (mixedSpecBranches.length > 1) {
      andConditions.push({
        OR: mixedSpecBranches.map((branch) => ({
          AND: [
            ...branch.product.map((specFilter) => ({ specifications: { some: specFilter } })),
            variantConditionsForBranch(branch.variant),
          ],
        })),
      });
    } else {
      andConditions.push(variantConditionsForBranch([]));
    }

    const where: any = {
      ...baseWhere,
      AND: andConditions,
    };

    if (query.countOnly === 'true' || query.countOnly === true) {
      const [total, facets] = await Promise.all([
        this.prisma.product.count({ where }),
        query.includeFacets === 'true' || query.includeFacets === true
          ? this.computeFacets(baseWhere, query, matchedCategoryIds)
          : Promise.resolve(undefined),
      ]);
      return {
        data: [],
        meta: { page: 1, limit: 0, total, totalPages: 0 },
        ...(facets ? { facets } : {}),
      };
    }

    let orderBy: any = { createdAt: 'desc' };
    if (query.sort === 'newest') {
      orderBy = [{ publishedAt: 'desc' }, { createdAt: 'desc' }];
    }

    const isDefaultSort = !query.sort || query.sort === 'default';
    const [allProductIds, total] = await Promise.all([
      isDefaultSort || query.sort === 'price-asc' || query.sort === 'price-desc'
        ? this.prisma.product.findMany({ where, select: { id: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] })
        : Promise.resolve(null),
      this.prisma.product.count({ where }),
    ]);

    const matchingVariantWhere = (productIds: string[]) => ({
      productId: { in: productIds },
      AND: [
        ...variantCondition,
        {
          OR: mixedSpecBranches.map((branch) => ({
            AND: [
              ...(branch.product.length
                ? [{ product: { AND: branch.product.map((specFilter) => ({ specifications: { some: specFilter } })) } }]
                : []),
              ...branch.variant.map((specFilter) => ({ specifications: { some: specFilter } })),
            ],
          })),
        },
      ],
    });

    const candidateProductIds = allProductIds?.map(({ id }) => id) ??
      (await this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: query.sort === 'newest'
          ? [{ publishedAt: 'desc' }, { createdAt: 'desc' }]
          : { createdAt: 'desc' },
        select: { id: true },
      })).map(({ id }) => id);
    let matchedVariants: any[] = [];
    if (candidateProductIds?.length) {
      matchedVariants = await this.prisma.productVariant.findMany({
        where: matchingVariantWhere(candidateProductIds),
        select: {
          id: true, productId: true, price: true, salePrice: true, pricingMode: true,
          inventoryMode: true, inventories: { select: { quantity: true, reservedQuantity: true } }, discounts: true,
        },
      });
    }

    const matchedVariantIdsByProduct = new Map<string, string[]>();
    for (const variant of matchedVariants) {
      const ids = matchedVariantIdsByProduct.get(variant.productId) ?? [];
      ids.push(variant.id);
      matchedVariantIdsByProduct.set(variant.productId, ids);
    }
    const variantPricesByProduct = new Map<string, { price: number; canBuy: boolean }[]>();
    for (const variant of matchedVariants) {
      const price = Number(getEffectivePrice(variant) ?? 0);
      const available = variant.inventories.reduce(
        (sum: number, inventory: { quantity: number; reservedQuantity: number }) => sum + Math.max(0, inventory.quantity - inventory.reservedQuantity),
        0,
      );
      const canBuy = variant.pricingMode === PricingMode.FIXED && price > 0 &&
        (variant.inventoryMode === InventoryMode.ORDER_ON_REQUEST || available > 0);
      const prices = variantPricesByProduct.get(variant.productId) ?? [];
      prices.push({ price, canBuy });
      variantPricesByProduct.set(variant.productId, prices);
    }
    const priceSortedIds = allProductIds && (query.sort === 'price-asc' || query.sort === 'price-desc')
      ? [...allProductIds].sort((left, right) => {
          const getSortPrice = (id: string) => {
            const variants = variantPricesByProduct.get(id) ?? [];
            const purchasable = variants.filter((variant) => variant.canBuy);
            const candidates = purchasable.length ? purchasable : variants;
            return candidates.length ? Math.min(...candidates.map((variant) => variant.price)) : null;
          };
          const leftPrice = getSortPrice(left.id);
          const rightPrice = getSortPrice(right.id);
          if (leftPrice == null) return rightPrice == null ? 0 : 1;
          if (rightPrice == null) return -1;
          return query.sort === 'price-asc' ? leftPrice - rightPrice : rightPrice - leftPrice;
        }).map(({ id }) => id)
      : null;
    const defaultSortedIds = allProductIds && isDefaultSort
      ? searchQuery
        ? await this.rankPublicProductSearchIds(searchQuery, { ids: allProductIds.map(({ id }) => id) })
        : await this.sortDefaultProductIds(
            allProductIds.map(({ id }) => id),
            typeof query.shuffleSeed === 'string' ? query.shuffleSeed.slice(0, 100) : 'default',
          )
      : null;

    const pageIds = (priceSortedIds ?? defaultSortedIds)?.slice(skip, skip + limit);
    const [items, facets] = await Promise.all([
      this.prisma.product.findMany({
        where: pageIds ? { ...where, id: { in: pageIds } } : where,
        ...(pageIds ? {} : { skip }),
        take: limit,
        orderBy: pageIds ? undefined : orderBy,
        include: {
          brand: true,
          productType: true,
          categories: { include: { category: true } },
          images: { orderBy: { sortOrder: 'asc' } },
          variants: {
            where: { status: 'ACTIVE', deletedAt: null },
            include: {
              inventories: { select: { quantity: true, reservedQuantity: true } },
              optionValues: {
                include: {
                  value: { include: { option: { select: { name: true } } } },
                },
              },
              specifications: {
                include: {
                  definition: true,
                  selectOption: true,
                },
              },
            },
          },
          specifications: {
            include: {
              definition: true,
              selectOption: true,
            },
          },
        },
      }),
      query.includeFacets === false
        ? Promise.resolve(undefined)
        : this.computeFacets(baseWhere, query, matchedCategoryIds),
    ]);

    const itemById = new Map(items.map((item) => [item.id, item]));
    const orderedItems = pageIds
      ? pageIds.flatMap((id) => {
          const item = itemById.get(id);
          return item ? [item] : [];
        })
      : items;

    return {
      data: (await this.withReviewSummaries(orderedItems)).map((item) => ({
        ...item,
        matchingVariantIds: candidateProductIds
          ? matchedVariantIdsByProduct.get(item.id) ?? []
          : [],
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      ...(facets ? { facets } : {}),
    };
  }

  async findForChat(criteria: { q?: string; minPrice?: number; maxPrice?: number; specs?: Record<string, string> }) {
    const query: Record<string, unknown> = {
      q: criteria.q?.slice(0, 120),
      minPrice: criteria.minPrice,
      maxPrice: criteria.maxPrice,
      page: 1,
      limit: 6,
      sort: 'price-asc',
      includeFacets: false,
    };
    for (const [key, value] of Object.entries(criteria.specs ?? {}).slice(0, 5)) {
      if (/^[a-zA-Z0-9_-]{1,80}$/.test(key) && typeof value === 'string') query[`spec_${key}`] = value.slice(0, 80);
    }
    const result = await this.findAllPublic(query);
    return result.data.map((product: any) => {
      const matchedIds = new Set(product.matchingVariantIds ?? []);
      const variants = product.variants.filter((variant: any) => matchedIds.has(variant.id)).map((variant: any) => ({
        sku: variant.sku,
        pricingMode: variant.pricingMode,
        price: variant.price?.toString() ?? null,
        comparePrice: variant.comparePrice?.toString() ?? null,
        inventoryMode: variant.inventoryMode,
        availableQuantity: variant.availableQuantity,
        options: variant.optionValues.map((item: any) => `${item.value.option.name}: ${item.value.value}`),
        specifications: variant.specifications.map((spec: any) => ({ name: spec.definition.label, value: spec.selectOption?.label ?? spec.valueText ?? spec.valueNumber?.toString() ?? (spec.valueBoolean == null ? null : String(spec.valueBoolean)) })).filter((spec: any) => spec.value != null),
      })).sort((left: any, right: any) => {
        const leftPrice = left.price == null ? Number.POSITIVE_INFINITY : Number(left.price);
        const rightPrice = right.price == null ? Number.POSITIVE_INFINITY : Number(right.price);
        return leftPrice - rightPrice;
      });
      return {
        name: product.name,
        brand: product.brand?.name ?? null,
        slug: product.slug,
        productType: product.productType?.name ?? null,
        categories: product.categories.map((item: any) => item.category.name),
        specifications: product.specifications.map((spec: any) => ({ name: spec.definition.label, value: spec.selectOption?.label ?? spec.valueText ?? spec.valueNumber?.toString() ?? (spec.valueBoolean == null ? null : String(spec.valueBoolean)) })).filter((spec: any) => spec.value != null),
        variants,
      };
    }).filter((product: any) => product.variants.length > 0);
  }

  async getChatFilterDefinitions() {
    return this.prisma.specificationDefinition.findMany({
      where: { isFilterable: true, group: { productType: { deletedAt: null } } },
      select: { key: true, label: true, dataType: true, unit: true, options: { where: { status: 'ACTIVE' }, select: { value: true, label: true } } },
      take: 100,
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  private async sortDefaultProductIds(productIds: string[], seed: string): Promise<string[]> {
    if (!productIds.length) return [];

    const [reviews, sales] = await Promise.all([
      this.prisma.productReview.groupBy({
        by: ['productId'],
        where: { productId: { in: productIds }, isVisible: true },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<Array<{ productId: string; quantity: number }>>(Prisma.sql`
        SELECT p.id AS "productId", SUM(oi.quantity)::int AS quantity
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        JOIN products p ON p.id = oi.product_snapshot->>'productId'
        WHERE o.status = 'COMPLETED' AND p.id IN (${Prisma.join(productIds)})
        GROUP BY p.id`),
    ]);
    const ratingByProductId = new Map(reviews.map((review) => [
      review.productId,
      review._count._all ? review._avg.rating ?? 0 : 0,
    ]));
    const salesByProductId = new Map(sales.map(({ productId, quantity }) => [productId, quantity]));
    const randomOrder = new Map(productIds.map((id) => [
      id,
      createHash('sha256').update(`${seed}:${id}`).digest('hex'),
    ]));
    const priority = (id: string) => {
      if ((ratingByProductId.get(id) ?? 0) >= 4) return 0;
      if ((salesByProductId.get(id) ?? 0) > 0) return 1;
      return 2;
    };

    return [...productIds].sort((left, right) => {
      const leftPriority = priority(left);
      const rightPriority = priority(right);
      if (leftPriority !== rightPriority) return leftPriority - rightPriority;
      if (leftPriority === 0) {
        return (ratingByProductId.get(right) ?? 0) - (ratingByProductId.get(left) ?? 0) ||
          (salesByProductId.get(right) ?? 0) - (salesByProductId.get(left) ?? 0) ||
          left.localeCompare(right);
      }
      if (leftPriority === 1) {
        return (salesByProductId.get(right) ?? 0) - (salesByProductId.get(left) ?? 0) ||
          (ratingByProductId.get(right) ?? 0) - (ratingByProductId.get(left) ?? 0) ||
          left.localeCompare(right);
      }
      return randomOrder.get(left)!.localeCompare(randomOrder.get(right)!);
    });
  }

  private async findVariantIdsByPriceRange(minPrice: number | null, maxPrice: number | null) {
    const now = new Date();
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT pv.id
      FROM product_variants pv
      LEFT JOIN LATERAL (
        SELECT discount_type, discount_value
        FROM product_discounts d
        WHERE d.variant_id = pv.id AND d.status = 'ACTIVE'
          AND d.start_at <= ${now} AND (d.end_at IS NULL OR d.end_at > ${now})
          AND (d.schedule_type = 'DATE_RANGE' OR (
            EXTRACT(HOUR FROM ${now}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh') * 60
              + EXTRACT(MINUTE FROM ${now}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh') >= d.daily_start_minute
            AND EXTRACT(HOUR FROM ${now}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh') * 60
              + EXTRACT(MINUTE FROM ${now}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh') < d.daily_end_minute
          ))
        ORDER BY d.start_at DESC LIMIT 1
      ) d ON TRUE
      WHERE pv.deleted_at IS NULL AND pv.status = 'ACTIVE' AND pv.pricing_mode = 'FIXED' AND pv.price IS NOT NULL
        AND (${minPrice}::numeric IS NULL OR
          (CASE WHEN d.discount_type = 'PERCENTAGE' THEN ROUND(pv.price - ROUND(pv.price * d.discount_value / 100))
                WHEN d.discount_type = 'FIXED' THEN ROUND(pv.price - d.discount_value)
                ELSE pv.price END) >= ${minPrice})
        AND (${maxPrice}::numeric IS NULL OR
          (CASE WHEN d.discount_type = 'PERCENTAGE' THEN ROUND(pv.price - ROUND(pv.price * d.discount_value / 100))
                WHEN d.discount_type = 'FIXED' THEN ROUND(pv.price - d.discount_value)
                ELSE pv.price END) <= ${maxPrice})
    `);
    return rows.map(({ id }) => id);
  }

  async findSearchSuggestions(rawQuery: string, rawPage = '1') {
    const q = normalizePublicSearchQuery(rawQuery);
    if (q.length < 2) return [];
    const requestedPage = Number.parseInt(rawPage, 10);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const limit = 8;

    const orderedIds = await this.rankPublicProductSearchIds(q, { take: limit + 1, skip: (page - 1) * limit });
    const hasMore = orderedIds.length > limit;
    const pageIds = orderedIds.slice(0, limit);
    const products = pageIds.length ? await this.prisma.product.findMany({
      where: { id: { in: pageIds } },
      select: {
        id: true,
        name: true,
        slug: true,
        brand: { select: { name: true } },
        images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { storageKey: true, alt: true } },
        variants: {
          where: { status: 'ACTIVE', deletedAt: null },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
          take: 1,
          select: { price: true, salePrice: true, pricingMode: true, sku: true },
        },
      },
    }) : [];
    const productsById = new Map(products.map((product) => [product.id, product]));
    const pageProducts = pageIds.flatMap((id) => {
      const product = productsById.get(id);
      return product ? [product] : [];
    });
    const pricedProducts = await this.withPublicPricesMany(pageProducts);
    const data = pricedProducts.map((product) => {
      const variant = product.variants[0] as typeof product.variants[number] & { comparePrice?: string | number | null };
      return ({
        id: product.id,
        name: product.name,
        slug: product.slug,
        brandName: product.brand?.name ?? null,
        imageStorageKey: product.images[0]?.storageKey ?? null,
        imageAlt: product.images[0]?.alt ?? null,
        price: variant?.price?.toString() ?? null,
        comparePrice: variant?.comparePrice?.toString() ?? null,
        pricingMode: product.variants[0]?.pricingMode ?? 'CONTACT',
      });
    });
    return { data, meta: { page, hasMore } };
  }

  private async computeFacets(
    baseWhere: any,
    query: any,
    matchedCategoryIds: string[] = [],
  ) {
    const categories = await this.prisma.category.findMany({
      where: {
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        imageStorageKey: true,
        imageAlt: true,
        parentId: true,
        sortOrder: true,
        _count: {
          select: {
            productCategories: {
              where: {
                product: { status: ProductStatus.PUBLISHED, deletedAt: null },
              },
            },
          },
        },
      },
      orderBy: { sortOrder: 'asc' },
    });

    const allProdCats = await this.prisma.productCategory.findMany({
      where: {
        product: { status: ProductStatus.PUBLISHED, deletedAt: null },
      },
      select: {
        productId: true,
        categoryId: true,
      },
    });

    // Build map of categoryId -> set of productIds for recursive subtree count
    const directProdsByCat = new Map<string, Set<string>>();
    for (const pc of allProdCats) {
      if (!directProdsByCat.has(pc.categoryId)) {
        directProdsByCat.set(pc.categoryId, new Set());
      }
      directProdsByCat.get(pc.categoryId)!.add(pc.productId);
    }

    const categoryScopeCondition: any = {};
    if (matchedCategoryIds && matchedCategoryIds.length > 0) {
      categoryScopeCondition.categories = {
        some: {
          categoryId: { in: matchedCategoryIds },
        },
      };
    }

    const scopeWhere = {
      ...baseWhere,
      ...categoryScopeCondition,
    };

    const brands = await this.prisma.brand.findMany({
      where: {
        deletedAt: null,
        products: {
          some: scopeWhere,
        },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        _count: {
          select: {
            products: {
              where: scopeWhere,
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const productTypes = await this.prisma.productType.findMany({
      where: {
        deletedAt: null,
        products: {
          some: scopeWhere,
        },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        _count: {
          select: {
            products: {
              where: scopeWhere,
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const priceBounds = await this.prisma.productVariant.aggregate({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        pricingMode: PricingMode.FIXED,
        price: { not: null },
        product: scopeWhere,
      },
      _min: { price: true },
      _max: { price: true },
    });
    const minPrice = Number(priceBounds._min.price ?? 0);
    const maxPrice = Number(priceBounds._max.price ?? 0);

    let effectiveProductType: string | null = null;
    if (query.productType) {
      const matchedPt = productTypes.find(
        (pt) => pt.slug === query.productType || pt.id === query.productType,
      );
      if (matchedPt) {
        effectiveProductType = matchedPt.slug;
      } else if (productTypes.length === 1) {
        effectiveProductType = productTypes[0].slug;
      }
    } else if (productTypes.length === 1) {
      effectiveProductType = productTypes[0].slug;
    }

    let specificationFacets: any[] = [];
    if (effectiveProductType) {
      const filterableDefs =
        await this.prisma.specificationDefinition.findMany({
          where: {
            isFilterable: true,
            group: {
              productType: {
                OR: [
                  { slug: effectiveProductType },
                  { id: effectiveProductType },
                ],
              },
            },
          },
          include: {
            options: {
              where: { status: 'ACTIVE' },
              orderBy: { sortOrder: 'asc' },
            },
            group: true,
          },
          orderBy: [{ group: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
        });

      specificationFacets = await Promise.all(
        filterableDefs.map(async (def) => {
        const valuesByKey = new Map<
          string,
          { id: string; value: string; label: string }
        >();
        for (const option of def.options) {
          valuesByKey.set(option.value, {
            id: option.id,
            value: option.value,
            label: option.label,
          });
        }

        // TEXT/NUMBER/BOOLEAN definitions have no SpecificationOption rows by design;
        // derive their visible filter choices from the values actually assigned to products.
        if (def.dataType !== 'SELECT') {
          const [productValues, variantValues] = await Promise.all([
            this.prisma.productSpecification.findMany({
              where: {
                specificationDefinitionId: def.id,
                product: {
                  ...scopeWhere,
                  productType: {
                    OR: [
                      { slug: effectiveProductType },
                      { id: effectiveProductType },
                    ],
                  },
                },
              },
              select: {
                valueText: true,
                valueNumber: true,
                valueBoolean: true,
                selectOption: { select: { id: true, value: true, label: true } },
              },
            }),
            this.prisma.variantSpecification.findMany({
              where: {
                specificationDefinitionId: def.id,
                variant: {
                  status: 'ACTIVE',
                  deletedAt: null,
                  product: {
                    ...scopeWhere,
                    productType: {
                      OR: [
                        { slug: effectiveProductType },
                        { id: effectiveProductType },
                      ],
                    },
                  },
                },
              },
              select: {
                valueText: true,
                valueNumber: true,
                valueBoolean: true,
                selectOption: { select: { id: true, value: true, label: true } },
              },
            }),
          ]);
          for (const row of [...productValues, ...variantValues]) {
            const option = row.selectOption;
            const value =
              option?.value ??
              (row.valueText !== null
                ? row.valueText
                : row.valueNumber !== null
                  ? String(row.valueNumber)
                  : row.valueBoolean !== null
                    ? String(row.valueBoolean)
                    : null);
            if (value === null) continue;
            valuesByKey.set(value, {
              id: option?.id ?? `${def.id}:${value}`,
              value,
              label:
                option?.label ??
                (def.dataType === 'BOOLEAN'
                  ? value === 'true'
                    ? 'Có'
                    : 'Không'
                  : value),
            });
          }
        }

        const optionsWithCount = await Promise.all(
          Array.from(valuesByKey.values()).map(async (opt) => {
            const valueConditions: any[] = [
              { specificationOptionId: opt.id },
              { valueText: opt.value },
            ];
            if (def.dataType === 'NUMBER' && Number.isFinite(Number(opt.value))) {
              valueConditions.push({ valueNumber: Number(opt.value) });
            } else if (def.dataType === 'BOOLEAN') {
              valueConditions.push({ valueBoolean: opt.value === 'true' });
            }
            const count = await this.prisma.product.count({
                where: {
                  ...scopeWhere,
                  productType: {
                    OR: [
                      { slug: effectiveProductType },
                      { id: effectiveProductType },
                    ],
                  },
                  OR: [
                    {
                      specifications: {
                        some: {
                          specificationDefinitionId: def.id,
                          OR: valueConditions,
                        },
                      },
                    },
                    {
                      variants: {
                        some: {
                          status: 'ACTIVE',
                          deletedAt: null,
                          specifications: {
                            some: {
                              specificationDefinitionId: def.id,
                              OR: valueConditions,
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              });
              return {
                id: opt.id,
                value: opt.value,
                label: opt.label,
                count,
              };
            }),
          );

          return {
            id: def.id,
            key: def.key,
            label: def.label,
            dataType: def.dataType,
            unit: def.unit,
            groupName: def.group?.name,
            options: optionsWithCount,
          };
        }),
      );
    }

    // Helper to calculate total distinct products in a category subtree
    const getSubtreeProductCount = (rootCatId: string): number => {
      const subCatIds = new Set<string>([rootCatId]);
      let added = true;
      while (added) {
        added = false;
        for (const c of categories) {
          if (c.parentId && subCatIds.has(c.parentId) && !subCatIds.has(c.id)) {
            subCatIds.add(c.id);
            added = true;
          }
        }
      }
      const distinctProdIds = new Set<string>();
      for (const catId of subCatIds) {
        const prodIds = directProdsByCat.get(catId);
        if (prodIds) {
          for (const pid of prodIds) {
            distinctProdIds.add(pid);
          }
        }
      }
      return distinctProdIds.size;
    };

    return {
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        imageStorageKey: c.imageStorageKey,
        imageAlt: c.imageAlt,
        parentId: c.parentId,
        count: getSubtreeProductCount(c.id),
      })),
      brands: brands.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        count: b._count.products,
      })),
      productTypes: productTypes.map((pt) => ({
        id: pt.id,
        name: pt.name,
        slug: pt.slug,
        count: pt._count.products,
      })),
      activeProductType: effectiveProductType,
      requiresProductTypeSelection:
        productTypes.length > 1 && !effectiveProductType,
      priceRange: {
        min: minPrice,
        max: maxPrice,
      },
      specifications: specificationFacets,
    };
  }

  // ======================================================
  // GET ONE PUBLIC PRODUCT BY SLUG
  // ======================================================

  async findOnePublicBySlug(slug: string) {
    const product = await this.prisma.product.findFirst({
      where: { slug, status: ProductStatus.PUBLISHED, deletedAt: null },
      include: {
        brand: true,
        productType: true,
        categories: { include: { category: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: {
          where: { status: 'ACTIVE', deletedAt: null },
          include: {
            specifications: {
              include: {
                definition: { include: { group: true } },
                selectOption: true,
              },
            },
            optionValues: { include: { value: { include: { option: true } } } },
            inventories: { select: { quantity: true, reservedQuantity: true } },
          },
        },
        relatedProducts: {
          orderBy: { sortOrder: 'asc' },
          where: { relatedProduct: { status: ProductStatus.PUBLISHED, deletedAt: null } },
          include: {
            relatedProduct: {
              include: {
                brand: true,
                productType: true,
                images: { orderBy: { sortOrder: 'asc' }, take: 1 },
                variants: {
                  where: { status: 'ACTIVE', deletedAt: null },
                  include: {
                    inventories: { select: { quantity: true, reservedQuantity: true } },
                    optionValues: { include: { value: { include: { option: true } } } },
                  },
                },
              },
            },
          },
        },
        options: {
          orderBy: { sortOrder: 'asc' },
          include: {
            values: { orderBy: { sortOrder: 'asc' } },
          },
        },
        specifications: {
          include: {
            definition: { include: { group: true } },
            selectOption: true,
            optionValues: { include: { specificationOption: true } },
          },
        },
      },
    });

    if (!product) {
      const cleanPath = `/${slug.trim().toLowerCase()}/`;
      const seoRoute = await this.prisma.seoRoute.findUnique({
        where: { path: cleanPath },
      });

      if (seoRoute && seoRoute.kind === 'REDIRECT' && seoRoute.targetPath) {
        throw new HttpException(
          {
            statusCode: HttpStatus.MOVED_PERMANENTLY,
            message: 'Moved Permanently',
            targetPath: seoRoute.targetPath,
          },
          HttpStatus.MOVED_PERMANENTLY,
        );
      }

      throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);
    }
    const introPostLinks = await this.prisma.productIntroPost.findMany({
      where: { productId: product.id, post: { kind: 'PRODUCT_INTRO', status: 'PUBLISHED', deletedAt: null } },
      orderBy: [{ sortOrder: 'asc' }, { postId: 'asc' }],
      include: {
        post: {
          include: {
            categories: { include: { category: true } },
            tags: { include: { tag: true } },
            relatedFrom: {
              orderBy: { sortOrder: 'asc' },
              where: { relatedPost: { kind: 'ARTICLE', status: 'PUBLISHED', deletedAt: null } },
              include: {
                relatedPost: {
                  include: {
                    categories: { include: { category: true } },
                    tags: { include: { tag: true } },
                    productForIntro: { select: { id: true, name: true, slug: true, status: true, deletedAt: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const introPosts = introPostLinks.map(({ post }) => post);
    const mainPost = introPosts[0] ?? null;
    const publicRelatedProducts = await this.withPublicPricesMany(product.relatedProducts.map(({ relatedProduct }) => relatedProduct));
    return {
      ...await this.withPublicPrices(product),
      mainPost,
      introPosts,
      relatedProducts: publicRelatedProducts,
    };
  }

  // ======================================================
  // GET ALL PRODUCTS (ADMIN)
  // ======================================================

  async findAllAdmin(query: { page?: number; limit?: number; q?: string; status?: string; condition?: string; categoryId?: string; brandId?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const searchQuery = query.q?.trim().replace(/\s+/g, ' ').slice(0, 100) ?? '';
    const buildWhere = (except?: 'category' | 'brand' | 'status' | 'condition'): Prisma.ProductWhereInput => {
      const where: Prisma.ProductWhereInput = { deletedAt: null };
      if (searchQuery) where.OR = [
        { name: { contains: searchQuery, mode: 'insensitive' } },
        { slug: { contains: searchQuery, mode: 'insensitive' } },
        { brand: { name: { contains: searchQuery, mode: 'insensitive' }, deletedAt: null } },
      ];
      if (except !== 'status' && query.status && Object.values(ProductStatus).includes(query.status as ProductStatus)) where.status = query.status as ProductStatus;
      if (except !== 'condition' && query.condition && Object.values(ProductCondition).includes(query.condition as ProductCondition)) where.variants = { some: { deletedAt: null, status: 'ACTIVE', condition: query.condition as ProductCondition } };
      if (except !== 'category' && query.categoryId) where.categories = { some: { categoryId: query.categoryId } };
      if (except !== 'brand' && query.brandId) where.brandId = query.brandId;
      return where;
    };
    const where = buildWhere();
    const categoryScope = buildWhere('category');
    const brandScope = buildWhere('brand');
    const statusScope = buildWhere('status');
    const conditionScope = buildWhere('condition');
    const statusValues = Object.values(ProductStatus);
    const conditionValues = Object.values(ProductCondition);
    const [items, total, categoryTotal, brandTotal, statusTotal, conditionTotal, categories, brands, statusCounts, conditionCounts] = await Promise.all([
      this.prisma.product.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit,
        include: {
          brand: true,
          productType: true,
          mainPost: { select: { id: true, title: true, kind: true, status: true, slug: true } },
          categories: { include: { category: true } },
          variants: { where: { deletedAt: null }, include: {
            inventories: { select: { quantity: true, reservedQuantity: true } },
            optionValues: { include: { value: { include: { option: { select: { name: true } } } } } },
          } },
          images: { orderBy: { sortOrder: 'asc' } },
        },
      }),
      this.prisma.product.count({ where }),
      this.prisma.product.count({ where: categoryScope }),
      this.prisma.product.count({ where: brandScope }),
      this.prisma.product.count({ where: statusScope }),
      this.prisma.product.count({ where: conditionScope }),
      this.prisma.category.findMany({ where: { deletedAt: null }, select: { id: true, name: true, _count: { select: { productCategories: { where: { product: categoryScope } } } } }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.brand.findMany({ where: { deletedAt: null }, select: { id: true, name: true, _count: { select: { products: { where: brandScope } } } }, orderBy: { name: 'asc' } }),
      Promise.all(statusValues.map((status) => this.prisma.product.count({ where: { ...statusScope, status } }))),
      Promise.all(conditionValues.map((condition) => this.prisma.product.count({ where: { ...conditionScope, variants: { some: { deletedAt: null, status: 'ACTIVE', condition } } } }))),
    ]);
    return {
      items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)),
      facets: {
        categoryTotal,
        categories: categories.map(({ _count, ...category }) => ({ ...category, count: _count.productCategories })),
        brandTotal,
        brands: brands.map(({ _count, ...brand }) => ({ ...brand, count: _count.products })),
        statusTotal,
        statuses: statusValues.map((value, index) => ({ value, count: statusCounts[index] })),
        conditionTotal,
        conditions: conditionValues.map((value, index) => ({ value, count: conditionCounts[index] })),
      },
    };
  }

  // ======================================================
  // GET ONE PRODUCT (ADMIN)
  // ======================================================

  async findOneAdmin(id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, deletedAt: null },
      include: {
        brand: true,
        productType: true,
        mainPost: { select: { id: true, title: true, kind: true, status: true, slug: true } },
        introPosts: { orderBy: [{ sortOrder: 'asc' }, { postId: 'asc' }], include: { post: { select: { id: true, title: true, kind: true, status: true, slug: true } } } },
        relatedProducts: {
          orderBy: { sortOrder: 'asc' },
          where: { relatedProduct: { deletedAt: null } },
          include: {
            relatedProduct: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                brand: { select: { id: true, name: true, slug: true } },
                images: { orderBy: { sortOrder: 'asc' }, take: 1 },
                variants: {
                  where: { deletedAt: null, status: 'ACTIVE' },
                  select: { id: true, sku: true, price: true, pricingMode: true, isDefault: true },
                },
              },
            },
          },
        },
        categories: { include: { category: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        options: {
          orderBy: { sortOrder: 'asc' },
          include: {
            values: { orderBy: { sortOrder: 'asc' } },
          },
        },
        specifications: {
          include: {
            definition: { include: { group: true } },
            selectOption: true,
          },
        },
        variants: {
          where: { deletedAt: null },
          include: {
            specifications: {
              include: {
                definition: { include: { group: true } },
                selectOption: true,
              },
            },
            optionValues: {
              include: {
                value: {
                  include: {
                    option: true,
                  },
                },
              },
            },
            inventories: true,
          },
        },
      },
    });
    if (!product) {
      throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);
    }
    return {
      ...product,
      introPosts: product.introPosts.map(({ post }) => post),
      relatedProducts: product.relatedProducts.map(({ relatedProduct }) => relatedProduct),
    };
  }

  // ======================================================
  // UPDATE PRODUCT (ADMIN)
  // ======================================================

  async update(id: string, data: UpdateProductDto, actorId?: string) {
    const existing = await this.findOneAdmin(id);

    const slug = data.slug ? data.slug.trim().toLowerCase() : existing.slug;
    if (data.slug && data.slug !== existing.slug) {
      const conflict = await this.prisma.product.findFirst({
        where: { slug, id: { not: id }, deletedAt: null },
      });
      if (conflict) {
        throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
      }
    }

    await this.validateProduct({ ...data, slug }, existing);
    this.logger.log(`Updating product id=${id} (${slug})`);

    return this.prisma.$transaction(async (tx) => {
      let warehouse = await tx.warehouse.findFirst();
      if (!warehouse) {
        warehouse = await tx.warehouse.create({
          data: { name: 'Kho mặc định' },
        });
      }

      const nextStatus = data.status ?? existing.status;
      let publishedAt = existing.publishedAt;
      if (nextStatus === ProductStatus.PUBLISHED && !existing.publishedAt) {
        publishedAt = new Date();
      }

      const product = await tx.product.update({
        where: { id },
        data: {
          name: data.name ?? existing.name,
          slug,
          status: nextStatus,
          publishedAt,
          description:
            data.description !== undefined
              ? data.description
              : existing.description,
          shortDescription:
            data.shortDescription !== undefined
              ? data.shortDescription
              : existing.shortDescription,
          seoTitle:
            data.seoTitle !== undefined ? data.seoTitle : existing.seoTitle,
          seoDescription:
            data.seoDescription !== undefined
              ? data.seoDescription
              : existing.seoDescription,
          vatRate: data.vatRate ?? existing.vatRate,
          brandId:
            data.brandId !== undefined
              ? data.brandId || null
              : existing.brandId,
          productTypeId:
            data.productTypeId !== undefined
              ? data.productTypeId || null
              : existing.productTypeId,
        },
      });

      if (data.categoryIds !== undefined) {
        await tx.productCategory.deleteMany({ where: { productId: id } });
        if (data.categoryIds.length > 0) {
          await tx.productCategory.createMany({
            data: data.categoryIds.map((categoryId) => ({
              productId: id,
              categoryId,
            })),
          });
        }
      }

      if (data.relatedProductIds !== undefined) {
        await this.setRelatedProducts(tx, id, data.relatedProductIds);
      }

      if (data.images !== undefined) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        if (data.images.length > 0) {
          await tx.productImage.createMany({
            data: data.images.map((img, idx) => ({
              productId: id,
              storageKey: img.url,
              alt: img.alt || null,
              sortOrder: img.sortOrder ?? idx,
            })),
          });
        }
      }

      if (data.specifications !== undefined) {
        await tx.productSpecification.deleteMany({ where: { productId: id } });
        if (data.specifications.length > 0) {
          await tx.productSpecification.createMany({
            data: data.specifications.map((s) => ({
              productId: id,
              specificationDefinitionId: s.specificationDefinitionId,
              valueText: s.valueText || null,
              valueNumber:
                s.valueNumber != null && s.valueNumber !== ''
                  ? Number(s.valueNumber)
                  : null,
              valueBoolean: s.valueBoolean ?? null,
              specificationOptionId: s.specificationOptionId || null,
            })),
          });
        }
      }

      // Explicitly delete variant option values first to avoid foreign key restrict errors
      if (data.options !== undefined || data.variants !== undefined) {
        await tx.variantOptionValue.deleteMany({
          where: {
            variant: { productId: id },
          },
        });
      }

      const optionValueMap = new Map<
        string,
        { id: string; opt: any; val: any }
      >();
      const linkedDefinitionIds = new Set<string>();

      if (data.options !== undefined) {
        await tx.productOption.deleteMany({ where: { productId: id } });
        for (let i = 0; i < data.options.length; i++) {
          const opt = data.options[i];
          if (opt.specificationDefinitionId) {
            linkedDefinitionIds.add(opt.specificationDefinitionId);
          }
          const createdOpt = await tx.productOption.create({
            data: {
              productId: id,
              name: opt.name,
              sortOrder: i,
              specificationDefinitionId: opt.specificationDefinitionId || null,
            },
          });

          for (let j = 0; j < opt.values.length; j++) {
            const valRaw = opt.values[j];
            const isComplex = typeof valRaw === 'object' && valRaw !== null;
            const valueStr = isComplex ? (valRaw as any).value : valRaw;
            const specOptId =
              opt.specificationDefinitionId && isComplex
                ? (valRaw as any).specificationOptionId
                : null;
            const specValNum =
              opt.specificationDefinitionId && isComplex
                ? (valRaw as any).specificationValueNumber
                : null;

            const createdVal = await tx.productOptionValue.create({
              data: {
                optionId: createdOpt.id,
                value: valueStr,
                sortOrder: j,
                specificationOptionId: specOptId || null,
                specificationValueNumber:
                  specValNum != null && specValNum !== ''
                    ? Number(specValNum)
                    : null,
              },
            });
            optionValueMap.set(
              `${opt.name.trim().toLowerCase()}:::${valueStr.trim().toLowerCase()}`,
              { id: createdVal.id, opt: createdOpt, val: createdVal },
            );
          }
        }
      } else if (data.variants !== undefined) {
        const existingOptions = await tx.productOption.findMany({
          where: { productId: id },
          include: { values: true },
        });
        for (const opt of existingOptions) {
          if (opt.specificationDefinitionId) {
            linkedDefinitionIds.add(opt.specificationDefinitionId);
          }
          for (const val of opt.values) {
            optionValueMap.set(
              `${opt.name.trim().toLowerCase()}:::${val.value.trim().toLowerCase()}`,
              { id: val.id, opt: { ...opt, values: [] }, val },
            );
          }
        }
      }

      if (data.variants !== undefined) {
        const existingVariants = await tx.productVariant.findMany({
          where: { productId: id },
          include: { specifications: true },
        });
        const existingSpecsMap = new Map<string, any[]>();
        for (const ev of existingVariants) {
          existingSpecsMap.set(ev.id, ev.specifications);
        }

        const existingLinkedDefinitionIds = new Set(
          existing.options?.map((o: any) => o.specificationDefinitionId).filter(Boolean) || []
        );

        const incomingVariantIds = data.variants.map((v) => v.id).filter(Boolean) as string[];
        const variantsToDelete = existingVariants.map(v => v.id).filter(id => !incomingVariantIds.includes(id));

        if (variantsToDelete.length > 0) {
          await tx.productVariant.updateMany({
            where: { id: { in: variantsToDelete } },
            data: { status: 'INACTIVE', deletedAt: new Date() },
          });
        }

        for (const v of data.variants) {
          const isFixed = v.pricingMode === PricingMode.FIXED;
          const variantData = {
            sku: v.sku?.trim() || null,
            pricingMode: v.pricingMode,
            price:
              isFixed && v.price != null && Number(v.price) > 0
                ? Number(v.price)
                : null,
            condition: v.condition,
            conditionNote: v.conditionNote || null,
            status: v.status as any,
            inventoryMode: v.inventoryMode,
            shippingWeightGrams: v.shippingWeightGrams ?? null,
            shippingLengthCm: v.shippingLengthCm ?? null,
            shippingWidthCm: v.shippingWidthCm ?? null,
            shippingHeightCm: v.shippingHeightCm ?? null,
            isDefault: v.isDefault,
          };

          let createdVariant;
          if (v.id && existingSpecsMap.has(v.id)) {
            createdVariant = await tx.productVariant.update({
              where: { id: v.id },
              data: variantData,
            });
            await tx.variantOptionValue.deleteMany({ where: { variantId: v.id } });
            await tx.variantSpecification.deleteMany({ where: { variantId: v.id } });

            const existingInventory = await tx.inventory.findFirst({
              where: { variantId: v.id, warehouseId: warehouse.id },
            });
            if (existingInventory) {
              if (v.quantity !== undefined && v.quantity !== existingInventory.quantity)
                throw new BadRequestException('Thay đổi tồn kho cần thực hiện tại Admin → Kho hàng để lưu lý do và lịch sử.');
            } else {
              await tx.inventory.create({
                data: {
                  variantId: v.id,
                  warehouseId: warehouse.id,
                  quantity: v.quantity ?? 0,
                  reservedQuantity: 0,
                },
              });
            }
          } else {
            createdVariant = await tx.productVariant.create({
              data: { ...variantData, productId: id },
            });
            await tx.inventory.create({
              data: {
                variantId: createdVariant.id,
                warehouseId: warehouse.id,
                quantity: v.quantity ?? 0,
                reservedQuantity: 0,
              },
            });
            if ((v.quantity ?? 0) > 0) await tx.stockMovement.create({ data: {
              type: 'IMPORT', quantity: v.quantity!, referenceType: 'MANUAL_ADJUSTMENT', note: 'Tồn kho ban đầu khi bổ sung phiên bản sản phẩm',
              variantId: createdVariant.id, warehouseId: warehouse.id, createdById: actorId ?? null,
              quantityBefore: 0, quantityAfter: v.quantity!, reservedBefore: 0, reservedAfter: 0,
            } });
          }

          const autoVariantSpecs: any[] = [];
          const autoSpecDefIds = new Set<string>();

          if (v.optionValues && v.optionValues.length > 0) {
            for (const ov of v.optionValues) {
              const key = `${ov.optionName.trim().toLowerCase()}:::${ov.value.trim().toLowerCase()}`;
              const valueData = optionValueMap.get(key);
              if (valueData) {
                await tx.variantOptionValue.create({
                  data: {
                    variantId: createdVariant.id,
                    valueId: valueData.id,
                  },
                });

                if (valueData.opt.specificationDefinitionId) {
                  autoSpecDefIds.add(valueData.opt.specificationDefinitionId);
                  autoVariantSpecs.push({
                    variantId: createdVariant.id,
                    specificationDefinitionId:
                      valueData.opt.specificationDefinitionId,
                    specificationOptionId:
                      valueData.val.specificationOptionId || null,
                    valueNumber:
                      valueData.val.specificationValueNumber != null
                        ? Number(valueData.val.specificationValueNumber)
                        : null,
                  });
                }
              }
            }
          }

          const filteredSpecs =
            v.specifications?.filter(
              (vs) => !linkedDefinitionIds.has(vs.specificationDefinitionId),
            ) || [];

          const incomingDefIds = new Set(
            filteredSpecs.map((s) => s.specificationDefinitionId),
          );

          const retainedSpecs: any[] = [];
          if (v.id && existingSpecsMap.has(v.id)) {
            const oldSpecs = existingSpecsMap.get(v.id) || [];
            for (const oldSpec of oldSpecs) {
              if (
                existingLinkedDefinitionIds.has(oldSpec.specificationDefinitionId) &&
                !linkedDefinitionIds.has(oldSpec.specificationDefinitionId) &&
                !incomingDefIds.has(oldSpec.specificationDefinitionId)
              ) {
                retainedSpecs.push({
                  variantId: createdVariant.id,
                  specificationDefinitionId: oldSpec.specificationDefinitionId,
                  valueText: oldSpec.valueText,
                  valueNumber: oldSpec.valueNumber,
                  valueBoolean: oldSpec.valueBoolean,
                  specificationOptionId: oldSpec.specificationOptionId,
                });
              }
            }
          }

          const specsByDefId = new Map<string, any>();

          // 1. autoVariantSpecs (from currently linked options)
          for (const s of autoVariantSpecs) {
            specsByDefId.set(s.specificationDefinitionId, s);
          }

          // 2. filteredSpecs (explicitly sent for unlinked definitions, e.g. direct input from UI)
          for (const vs of filteredSpecs) {
            if (!specsByDefId.has(vs.specificationDefinitionId)) {
              const numVal =
                vs.valueNumber != null && vs.valueNumber !== ''
                  ? Number(vs.valueNumber)
                  : vs.valueText != null &&
                      vs.valueText !== '' &&
                      !isNaN(Number(vs.valueText))
                    ? Number(vs.valueText)
                    : null;

              specsByDefId.set(vs.specificationDefinitionId, {
                variantId: createdVariant.id,
                specificationDefinitionId: vs.specificationDefinitionId,
                valueText: vs.valueText || null,
                valueNumber: numVal,
                valueBoolean: vs.valueBoolean ?? null,
                specificationOptionId: vs.specificationOptionId || null,
              });
            }
          }

          // 3. retainedSpecs (from DB when unlinking if not supplied in filteredSpecs)
          for (const s of retainedSpecs) {
            if (!specsByDefId.has(s.specificationDefinitionId)) {
              specsByDefId.set(s.specificationDefinitionId, s);
            }
          }

          const allVariantSpecs = Array.from(specsByDefId.values());

          if (allVariantSpecs.length > 0) {
            await tx.variantSpecification.createMany({
              data: allVariantSpecs,
            });
          }
        }
      }

      const oldSlug = existing.slug;
      const newSlug = slug;
      if (product.status === ProductStatus.PUBLISHED) {
        await tx.seoRoute.upsert({
          where: { path: `/${newSlug}/` },
          update: {
            kind: 'CANONICAL',
            targetType: 'PRODUCT',
            targetId: product.id,
            targetPath: null,
          },
          create: {
            path: `/${newSlug}/`,
            kind: 'CANONICAL',
            targetType: 'PRODUCT',
            targetId: product.id,
          },
        });

        if (oldSlug !== newSlug) {
          await tx.seoRoute.upsert({
            where: { path: `/${oldSlug}/` },
            update: {
              kind: 'REDIRECT',
              targetType: 'PRODUCT',
              targetPath: `/${newSlug}/`,
              targetId: product.id,
            },
            create: {
              path: `/${oldSlug}/`,
              kind: 'REDIRECT',
              targetType: 'PRODUCT',
              targetPath: `/${newSlug}/`,
              targetId: product.id,
            },
          });

          // Ensure all historical redirects point directly to the final newSlug (No redirect chains)
          await tx.seoRoute.updateMany({
            where: {
              targetId: product.id,
              kind: 'REDIRECT',
              path: { not: `/${newSlug}/` },
            },
            data: {
              targetPath: `/${newSlug}/`,
            },
          });
        }
      }

      if (actorId) {
        const auditProduct = await tx.product.findUnique({ where: { id: product.id }, include: auditProductInclude });
        await tx.auditLog.create({ data: { userId: actorId, action: 'PRODUCT_UPDATED', resourceType: 'PRODUCT', resourceId: product.id,
          before: productAuditSnapshot(existing),
          after: auditProduct ? productAuditSnapshot(auditProduct) : { name: product.name, slug: product.slug, status: product.status } } });
      }

      return product;
    });
  }

  // ======================================================
  // REMOVE (SOFT-DELETE) PRODUCT (ADMIN)
  // ======================================================

  async remove(id: string, actorId?: string) {
    const existing = await this.findOneAdmin(id);

    this.logger.log(`Soft-deleting product id=${id}`);

    return this.prisma.$transaction(async (tx) => {
      const deleted = await tx.product.update({ where: { id }, data: { deletedAt: new Date() } });
      if (actorId) await tx.auditLog.create({ data: { userId: actorId, action: 'PRODUCT_DELETED', resourceType: 'PRODUCT', resourceId: id,
        before: productAuditSnapshot(existing), after: { name: deleted.name, slug: deleted.slug, status: deleted.status, deleted: true } } });
      return deleted;
    });
  }
}
