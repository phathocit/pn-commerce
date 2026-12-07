import { Injectable } from '@nestjs/common';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { NotFoundAppException } from 'src/common/exceptions/app.exception';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { LogisticsIntegrationService } from '../logistics/logistics-integration.service';
import type {
  CustomerAddressDto,
  UpdateCustomerAddressDto,
} from './dto/customer-address.dto';

@Injectable()
export class CustomerAddressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logistics: LogisticsIntegrationService,
  ) {}

  list(userId: string) {
    return this.prisma.customerAddress.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
      select: {
        id: true,
        label: true,
        receiverName: true,
        receiverPhone: true,
        addressFormat: true,
        provinceCode: true,
        provinceName: true,
        districtCode: true,
        districtName: true,
        wardCode: true,
        wardName: true,
        addressDetail: true,
        isDefault: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async create(userId: string, dto: CustomerAddressDto) {
    const address = await this.logistics.resolveCheckoutAddress(dto.provinceCode, dto.wardCode, dto.addressFormat, dto.districtCode);
    const count = await this.prisma.customerAddress.count({
      where: { userId },
    });
    const isDefault = count === 0;

    return this.prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.customerAddress.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.customerAddress.create({
        data: {
          userId,
          label: dto.label,
          receiverName: dto.receiverName,
          receiverPhone: dto.receiverPhone,
          addressFormat: address.addressFormat,
          provinceCode: address.provinceCode,
          provinceName: address.provinceName,
          districtCode: address.districtCode,
          districtName: address.districtName,
          wardCode: address.wardCode,
          wardName: address.wardName,
          addressDetail: dto.addressDetail,
          isDefault,
        },
      });
    });
  }

  async update(userId: string, id: string, dto: UpdateCustomerAddressDto) {
    const current = await this.findOwned(userId, id);
    const address = await this.logistics.resolveCheckoutAddress(
      dto.provinceCode ?? current.provinceCode,
      dto.wardCode ?? current.wardCode,
      dto.addressFormat ?? current.addressFormat as 'CURRENT' | 'LEGACY',
      dto.districtCode === undefined ? current.districtCode : dto.districtCode,
    );
    return this.prisma.$transaction(async (tx) => {
      return tx.customerAddress.update({
        where: { id },
        data: {
          ...dto,
          addressFormat: address.addressFormat,
          provinceCode: address.provinceCode,
          provinceName: address.provinceName,
          districtCode: address.districtCode,
          districtName: address.districtName,
          wardCode: address.wardCode,
          wardName: address.wardName,
        },
      });
    });
  }

  async setDefault(userId: string, id: string) {
    await this.findOwned(userId, id);
    return this.prisma.$transaction(async (tx) => {
      await tx.customerAddress.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });
      return tx.customerAddress.update({
        where: { id },
        data: { isDefault: true },
      });
    });
  }

  async remove(userId: string, id: string) {
    const current = await this.findOwned(userId, id);
    return this.prisma.$transaction(async (tx) => {
      await tx.customerAddress.delete({ where: { id } });
      if (current.isDefault) {
        const next = await tx.customerAddress.findFirst({
          where: { userId },
          orderBy: { updatedAt: 'desc' },
          select: { id: true },
        });
        if (next) {
          await tx.customerAddress.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
        }
      }
      return { message: 'Đã xóa địa chỉ.' };
    });
  }

  private async findOwned(userId: string, id: string) {
    const address = await this.prisma.customerAddress.findFirst({
      where: { id, userId },
    });
    if (!address)
      throw new NotFoundAppException(ErrorCode.CUSTOMER_ADDRESS_NOT_FOUND);
    return address;
  }
}
