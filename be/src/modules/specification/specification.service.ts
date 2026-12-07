import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { CreateSpecificationGroupDto } from './dto/create-specification-group.dto';
import { UpdateSpecificationGroupDto } from './dto/update-specification-group.dto';
import { CreateSpecificationDefinitionDto } from './dto/create-specification-definition.dto';
import { UpdateSpecificationDefinitionDto } from './dto/update-specification-definition.dto';
import { CreateSpecificationOptionDto } from './dto/create-specification-option.dto';
import { UpdateSpecificationOptionDto } from './dto/update-specification-option.dto';
import {
  BadRequestAppException,
  ConflictAppException,
  NotFoundAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { SpecificationDataType } from 'generated/prisma/client';

@Injectable()
export class SpecificationService {
  private readonly logger = new Logger(SpecificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ======================================================
  // SPECIFICATION GROUPS
  // ======================================================

  async createGroup(dto: CreateSpecificationGroupDto) {
    const existing = await this.prisma.specificationGroup.findFirst({
      where: {
        productTypeId: dto.productTypeId,
        name: dto.name,
      },
    });

    if (existing) {
      throw new ConflictAppException(ErrorCode.DB_CONFLICT);
    }

    this.logger.log(`Creating specification group '${dto.name}' for type ${dto.productTypeId}`);
    return this.prisma.specificationGroup.create({
      data: {
        productTypeId: dto.productTypeId,
        name: dto.name,
        sortOrder: dto.sortOrder ?? 0,
      },
      include: {
        definitions: {
          include: {
            options: {
              orderBy: { sortOrder: 'asc' },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
  }

  async updateGroup(id: string, dto: UpdateSpecificationGroupDto) {
    const group = await this.prisma.specificationGroup.findUnique({
      where: { id },
    });
    if (!group) {
      throw new NotFoundAppException(ErrorCode.SPEC_GROUP_NOT_FOUND);
    }

    if (dto.name && dto.name !== group.name) {
      const conflict = await this.prisma.specificationGroup.findFirst({
        where: {
          productTypeId: group.productTypeId,
          name: dto.name,
          id: { not: id },
        },
      });
      if (conflict) {
        throw new ConflictAppException(ErrorCode.DB_CONFLICT);
      }
    }

    return this.prisma.specificationGroup.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
      include: {
        definitions: {
          include: {
            options: {
              orderBy: { sortOrder: 'asc' },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
  }

  async deleteGroup(id: string) {
    const group = await this.prisma.specificationGroup.findUnique({
      where: { id },
      include: {
        _count: {
          select: { definitions: true },
        },
      },
    });
    if (!group) {
      throw new NotFoundAppException(ErrorCode.SPEC_GROUP_NOT_FOUND);
    }

    if (group._count.definitions > 0) {
      throw new BadRequestAppException(ErrorCode.SPEC_GROUP_HAS_DEFS);
    }

    return this.prisma.specificationGroup.delete({
      where: { id },
    });
  }

  async getGroupsByProductType(productTypeId: string) {
    return this.prisma.specificationGroup.findMany({
      where: { productTypeId },
      orderBy: { sortOrder: 'asc' },
      include: {
        definitions: {
          orderBy: { sortOrder: 'asc' },
          include: {
            options: {
              orderBy: { sortOrder: 'asc' },
            },
          },
        },
      },
    });
  }

  // ======================================================
  // SPECIFICATION DEFINITIONS
  // ======================================================

  async createDefinition(dto: CreateSpecificationDefinitionDto) {
    const group = await this.prisma.specificationGroup.findUnique({
      where: { id: dto.groupId },
    });
    if (!group) {
      throw new NotFoundAppException(ErrorCode.SPEC_GROUP_NOT_FOUND);
    }

    const existingKey = await this.prisma.specificationDefinition.findUnique({
      where: {
        groupId_key: {
          groupId: dto.groupId,
          key: dto.key,
        },
      },
    });
    if (existingKey) {
      throw new ConflictAppException(ErrorCode.DB_CONFLICT);
    }

    if (
      dto.dataType !== SpecificationDataType.SELECT &&
      dto.options &&
      dto.options.length > 0
    ) {
      throw new BadRequestAppException(ErrorCode.SPEC_DEF_NOT_SELECT);
    }

    return this.prisma.$transaction(async (tx) => {
      const def = await tx.specificationDefinition.create({
        data: {
          groupId: dto.groupId,
          key: dto.key,
          label: dto.label,
          dataType: dto.dataType,
          unit: dto.unit || null,
          sortOrder: dto.sortOrder ?? 0,
          isRequired: dto.isRequired ?? false,
          isFilterable: dto.isFilterable ?? false,
        },
      });

      if (
        dto.dataType === SpecificationDataType.SELECT &&
        dto.options &&
        dto.options.length > 0
      ) {
        await tx.specificationOption.createMany({
          data: dto.options.map((opt, idx) => ({
            specificationDefinitionId: def.id,
            value: opt.value,
            label: opt.label,
            sortOrder: opt.sortOrder ?? idx,
          })),
        });
      }

      return tx.specificationDefinition.findUnique({
        where: { id: def.id },
        include: {
          options: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      });
    });
  }

  async updateDefinition(id: string, dto: UpdateSpecificationDefinitionDto) {
    const def = await this.prisma.specificationDefinition.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            productSpecifications: true,
            variantSpecifications: true,
          },
        },
      },
    });
    if (!def) {
      throw new NotFoundAppException(ErrorCode.SPEC_DEF_NOT_FOUND);
    }

    const inUse =
      def._count.productSpecifications > 0 ||
      def._count.variantSpecifications > 0;

    if (dto.key && dto.key !== def.key && inUse) {
      throw new BadRequestAppException(ErrorCode.SPEC_DEF_KEY_LOCKED);
    }

    if (dto.dataType && dto.dataType !== def.dataType && inUse) {
      throw new BadRequestAppException(ErrorCode.SPEC_DEF_TYPE_MISMATCH);
    }

    const targetGroupId = dto.groupId ?? def.groupId;
    const targetKey = dto.key ?? def.key;

    if (
      (dto.groupId && dto.groupId !== def.groupId) ||
      (dto.key && dto.key !== def.key)
    ) {
      const existing = await this.prisma.specificationDefinition.findUnique({
        where: {
          groupId_key: {
            groupId: targetGroupId,
            key: targetKey,
          },
        },
      });
      if (existing && existing.id !== id) {
        throw new ConflictAppException(ErrorCode.DB_CONFLICT);
      }
    }

    return this.prisma.specificationDefinition.update({
      where: { id },
      data: {
        ...(dto.key ? { key: dto.key } : {}),
        ...(dto.label ? { label: dto.label } : {}),
        ...(dto.dataType ? { dataType: dto.dataType } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.isRequired !== undefined ? { isRequired: dto.isRequired } : {}),
        ...(dto.isFilterable !== undefined
          ? { isFilterable: dto.isFilterable }
          : {}),
        ...(dto.groupId ? { groupId: dto.groupId } : {}),
      },
      include: {
        options: {
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
  }

  async deleteDefinition(id: string) {
    const def = await this.prisma.specificationDefinition.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            productSpecifications: true,
            variantSpecifications: true,
          },
        },
      },
    });
    if (!def) {
      throw new NotFoundAppException(ErrorCode.SPEC_DEF_NOT_FOUND);
    }

    const inUse =
      def._count.productSpecifications > 0 ||
      def._count.variantSpecifications > 0;
    if (inUse) {
      throw new BadRequestAppException(ErrorCode.SPEC_DEF_IN_USE);
    }

    return this.prisma.specificationDefinition.delete({
      where: { id },
    });
  }

  // ======================================================
  // SPECIFICATION OPTIONS
  // ======================================================

  async createOption(dto: CreateSpecificationOptionDto) {
    const def = await this.prisma.specificationDefinition.findUnique({
      where: { id: dto.specificationDefinitionId },
    });
    if (!def) {
      throw new NotFoundAppException(ErrorCode.SPEC_DEF_NOT_FOUND);
    }

    if (def.dataType !== SpecificationDataType.SELECT) {
      throw new BadRequestAppException(ErrorCode.SPEC_DEF_NOT_SELECT);
    }

    const existing = await this.prisma.specificationOption.findUnique({
      where: {
        specificationDefinitionId_value: {
          specificationDefinitionId: dto.specificationDefinitionId,
          value: dto.value,
        },
      },
    });
    if (existing) {
      throw new ConflictAppException(ErrorCode.DB_CONFLICT);
    }

    return this.prisma.specificationOption.create({
      data: {
        specificationDefinitionId: dto.specificationDefinitionId,
        value: dto.value,
        label: dto.label,
        sortOrder: dto.sortOrder ?? 0,
        status: dto.status ?? 'ACTIVE',
      },
    });
  }

  async updateOption(id: string, dto: UpdateSpecificationOptionDto) {
    const opt = await this.prisma.specificationOption.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            productSpecifications: true,
            variantSpecifications: true,
          },
        },
      },
    });
    if (!opt) {
      throw new NotFoundAppException(ErrorCode.SPEC_OPT_NOT_FOUND);
    }

    const inUse =
      opt._count.productSpecifications > 0 ||
      opt._count.variantSpecifications > 0;

    if (dto.value && dto.value !== opt.value && inUse) {
      throw new BadRequestAppException(ErrorCode.SPEC_OPT_VALUE_LOCKED);
    }

    if (dto.value && dto.value !== opt.value) {
      const conflict = await this.prisma.specificationOption.findUnique({
        where: {
          specificationDefinitionId_value: {
            specificationDefinitionId: opt.specificationDefinitionId,
            value: dto.value,
          },
        },
      });
      if (conflict && conflict.id !== id) {
        throw new ConflictAppException(ErrorCode.DB_CONFLICT);
      }
    }

    return this.prisma.specificationOption.update({
      where: { id },
      data: {
        ...(dto.value ? { value: dto.value } : {}),
        ...(dto.label ? { label: dto.label } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
    });
  }

  async deleteOption(id: string) {
    const opt = await this.prisma.specificationOption.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            productSpecifications: true,
            variantSpecifications: true,
          },
        },
      },
    });
    if (!opt) {
      throw new NotFoundAppException(ErrorCode.SPEC_OPT_NOT_FOUND);
    }

    const inUse =
      opt._count.productSpecifications > 0 ||
      opt._count.variantSpecifications > 0;
    if (inUse) {
      throw new BadRequestAppException(ErrorCode.SPEC_OPT_IN_USE);
    }

    return this.prisma.specificationOption.delete({
      where: { id },
    });
  }
}
