import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { CreateProductTypeDto } from './dto/create-product-type.dto';
import { UpdateProductTypeDto } from './dto/update-product-type.dto';
import {
  ConflictAppException,
  NotFoundAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import type { ProductTypeResponse } from './responses/product-type.response';

@Injectable()
export class ProductTypeService {
  private readonly logger = new Logger(ProductTypeService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ======================================================
  // CREATE PRODUCT TYPE
  // ======================================================

  async create(data: CreateProductTypeDto): Promise<ProductTypeResponse> {
    if (data.slug) {
      const existing = await this.prisma.productType.findFirst({
        where: { slug: data.slug, deletedAt: null },
      });
      if (existing) {
        throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
      }
    }

    this.logger.log(`Creating product type: ${data.name}`);

    return this.prisma.productType.create({
      data: {
        name: data.name,
        slug: data.slug,
      },
    });
  }

  // ======================================================
  // GET ALL PRODUCT TYPES
  // ======================================================

  async findAll(): Promise<ProductTypeResponse[]> {
    return this.prisma.productType.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  // ======================================================
  // GET ONE PRODUCT TYPE
  // ======================================================

  async findOne(id: string): Promise<ProductTypeResponse> {
    const productType = await this.prisma.productType.findFirst({
      where: { id, deletedAt: null },
    });

    if (!productType) {
      throw new NotFoundAppException(ErrorCode.TYPE_NOT_FOUND);
    }

    return productType;
  }

  // ======================================================
  // UPDATE PRODUCT TYPE
  // ======================================================

  async update(
    id: string,
    data: UpdateProductTypeDto,
  ): Promise<ProductTypeResponse> {
    await this.findOne(id);

    if (data.slug) {
      const existing = await this.prisma.productType.findFirst({
        where: { slug: data.slug, id: { not: id }, deletedAt: null },
      });
      if (existing) {
        throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
      }
    }

    this.logger.log(`Updating product type id=${id}`);

    return this.prisma.productType.update({
      where: { id },
      data,
    });
  }

  // ======================================================
  // REMOVE (SOFT-DELETE) PRODUCT TYPE
  // ======================================================

  async remove(id: string): Promise<ProductTypeResponse> {
    await this.findOne(id);

    this.logger.log(`Soft-deleting product type id=${id}`);

    return this.prisma.productType.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }
}
