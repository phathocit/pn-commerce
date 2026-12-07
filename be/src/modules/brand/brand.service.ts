import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { CreateBrandDto } from './dto/create-brand.dto';
import { UpdateBrandDto } from './dto/update-brand.dto';
import {
  ConflictAppException,
  NotFoundAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import type { BrandResponse } from './responses/brand.response';

@Injectable()
export class BrandService {
  private readonly logger = new Logger(BrandService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ======================================================
  // CREATE BRAND
  // ======================================================

  async create(data: CreateBrandDto): Promise<BrandResponse> {
    if (data.slug) {
      const existing = await this.prisma.brand.findFirst({
        where: { slug: data.slug, deletedAt: null },
      });
      if (existing) {
        throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
      }
    }

    this.logger.log(`Creating brand: ${data.name}`);

    return this.prisma.brand.create({
      data: {
        name: data.name,
        slug: data.slug,
        status: data.status,
      },
    });
  }

  // ======================================================
  // GET ALL BRANDS
  // ======================================================

  async findAll(): Promise<BrandResponse[]> {
    return this.prisma.brand.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  // ======================================================
  // GET ONE BRAND
  // ======================================================

  async findOne(id: string): Promise<BrandResponse> {
    const brand = await this.prisma.brand.findFirst({
      where: { id, deletedAt: null },
    });

    if (!brand) {
      throw new NotFoundAppException(ErrorCode.BRAND_NOT_FOUND);
    }

    return brand;
  }

  // ======================================================
  // UPDATE BRAND
  // ======================================================

  async update(id: string, data: UpdateBrandDto): Promise<BrandResponse> {
    await this.findOne(id);

    if (data.slug) {
      const existing = await this.prisma.brand.findFirst({
        where: { slug: data.slug, id: { not: id }, deletedAt: null },
      });
      if (existing) {
        throw new ConflictAppException(ErrorCode.SLUG_EXISTS);
      }
    }

    this.logger.log(`Updating brand id=${id}`);

    return this.prisma.brand.update({
      where: { id },
      data,
    });
  }

  // ======================================================
  // REMOVE (SOFT-DELETE) BRAND
  // ======================================================

  async remove(id: string): Promise<BrandResponse> {
    await this.findOne(id);

    this.logger.log(`Soft-deleting brand id=${id}`);

    return this.prisma.brand.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }
}
