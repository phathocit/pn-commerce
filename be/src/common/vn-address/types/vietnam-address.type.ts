export interface ProvinceData {
  id: string;
  name: string;
}

export interface WardData {
  id: string;
  name: string;
  provinceId: string;
}

export interface ResolvedAddress {
  provinceCode: string;
  provinceName: string;
  wardCode: string;
  wardName: string;
}
