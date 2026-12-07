export type CustomerAddress = {
  id: string;
  label: string;
  receiverName: string;
  receiverPhone: string;
  addressFormat: "CURRENT" | "LEGACY";
  provinceCode: string;
  provinceName: string;
  districtCode: string | null;
  districtName: string | null;
  wardCode: string;
  wardName: string;
  addressDetail: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CustomerAddressInput = Pick<
  CustomerAddress,
  "label" | "receiverName" | "receiverPhone" | "addressFormat" | "provinceCode" | "districtCode" | "wardCode" | "addressDetail"
>;
