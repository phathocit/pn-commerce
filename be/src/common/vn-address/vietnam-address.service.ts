import { Injectable } from '@nestjs/common';

import provincesJson from './data/provinces.json';
import wardsJson from './data/wards.json';
import type {
  ProvinceData,
  ResolvedAddress,
  WardData,
} from './types/vietnam-address.type';
import { BadRequestAppException } from '../exceptions/app.exception';
import { ErrorCode } from '../constants/error-code.constant';

const provinces = provincesJson as ProvinceData[];

const wards = wardsJson as WardData[];

@Injectable()
export class VietnamAddressService {
  private readonly provinceMap = new Map<string, ProvinceData>(
    provinces.map((province) => [province.id, province]),
  );

  private readonly wardMap = new Map<string, WardData>(
    wards.map((ward) => [ward.id, ward]),
  );

  findProvince(provinceCode: string): ProvinceData | undefined {
    return this.provinceMap.get(provinceCode);
  }

  findWard(wardCode: string): WardData | undefined {
    return this.wardMap.get(wardCode);
  }

  listProvinces(): ProvinceData[] {
    return provinces;
  }

  listWards(provinceCode: string): WardData[] {
    if (!this.findProvince(provinceCode)) {
      throw new BadRequestAppException(ErrorCode.ADDR_PROVINCE_INVALID);
    }
    return wards.filter((ward) => ward.provinceId === provinceCode);
  }

  resolveAddress(provinceCode: string, wardCode: string): ResolvedAddress {
    const province = this.findProvince(provinceCode);

    if (!province) {
      throw new BadRequestAppException(ErrorCode.ADDR_PROVINCE_INVALID);
    }

    const ward = this.findWard(wardCode);

    if (!ward) {
      throw new BadRequestAppException(ErrorCode.ADDR_WARD_INVALID);
    }

    if (ward.provinceId !== province.id) {
      throw new BadRequestAppException(ErrorCode.ADDR_WARD_PROVINCE_MISMATCH);
    }

    return {
      provinceCode: province.id,
      provinceName: province.name,
      wardCode: ward.id,
      wardName: ward.name,
    };
  }
}
