import { LogisticsIntegrationService } from './logistics-integration.service';

describe('LogisticsIntegrationService checkout address catalog', () => {
  const cache = new Map<string, unknown>();
  const redis = {
    jGet: jest.fn(async (key: string) => cache.get(key) ?? null),
    jSet: jest.fn(async (key: string, value: unknown) => { cache.set(key, value); }),
  };
  const prisma = { logisticsIntegrationSettings: { upsert: jest.fn(), findUnique: jest.fn() } };
  const service = new LogisticsIntegrationService(
    prisma as never,
    {} as never,
    redis as never,
    {} as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    cache.clear();
    jest.spyOn(service as any, 'ghnCredentials').mockResolvedValue({ token: 'token', shopId: '123', environment: 'STAGING' });
    jest.spyOn(service as any, 'ghnLegacyGet').mockImplementation(async (_credentials: unknown, path: string) => {
      if (path.endsWith('/province')) return [{ ProvinceID: 202, ProvinceName: 'Hồ Chí Minh', Status: 1 }];
      if (path.endsWith('/district')) return [{ DistrictID: 3695, DistrictName: 'Thành Phố Thủ Đức', ProvinceID: 202, Status: 1 }];
      return [{ WardCode: '90750', WardName: 'Phường Hiệp Bình', DistrictID: 3695, Status: 1 }];
    });
    jest.spyOn(service as any, 'ghnGet').mockImplementation(async (_credentials: unknown, path: string) => {
      if (path.includes('/master-data/province/')) return [{ _id: 202, name: 'Hồ Chí Minh', status: 1 }];
      return [{ _id: 20101, name: 'Phường Chợ Quán', parent_id: 202, status: 1 }];
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('validates and persists unique province fallback fees', async () => {
    prisma.logisticsIntegrationSettings.upsert.mockResolvedValue({});
    prisma.logisticsIntegrationSettings.findUnique.mockResolvedValue(null);

    const result = await service.saveShippingFallbackFees('admin-1', [
      { addressFormat: 'CURRENT', provinceCode: '79', provinceName: 'Hồ Chí Minh', fee: 35000 },
    ]);

    expect(prisma.logisticsIntegrationSettings.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ shippingFallbackFees: [{ addressFormat: 'CURRENT', provinceCode: '79', provinceName: 'Hồ Chí Minh', fee: 35000 }] }),
    }));
    expect(result.shippingFallbackFees).toEqual([]);
  });

  it('returns only the fallback fee matching the selected address format and province', async () => {
    prisma.logisticsIntegrationSettings.findUnique.mockResolvedValue({ shippingFallbackFees: [
      { addressFormat: 'CURRENT', provinceCode: '79', provinceName: 'Hồ Chí Minh', fee: 35000 },
      { addressFormat: 'LEGACY', provinceCode: '79', provinceName: 'Hồ Chí Minh', fee: 40000 },
    ] });

    await expect(service.checkoutShippingFallbackFee('CURRENT', '79')).resolves.toEqual({
      addressFormat: 'CURRENT', provinceCode: '79', provinceName: 'Hồ Chí Minh', fee: 35000,
    });
    await expect(service.checkoutShippingFallbackFee('CURRENT', '1')).resolves.toBeNull();
    await expect(service.checkoutShippingFallbackFee('LEGACY', '79')).resolves.toMatchObject({ fee: 40000 });
  });

  it('rejects duplicate format/province fallback fees before saving', async () => {
    await expect(service.saveShippingFallbackFees('admin-1', [
      { addressFormat: 'LEGACY', provinceCode: '79', provinceName: 'Hồ Chí Minh', fee: 35000 },
      { addressFormat: 'LEGACY', provinceCode: '79', provinceName: 'TP Hồ Chí Minh', fee: 40000 },
    ])).rejects.toThrow('Không thể cấu hình trùng tỉnh/thành');
    expect(prisma.logisticsIntegrationSettings.upsert).not.toHaveBeenCalled();
  });

  it('resolves selected province and ward against the live GHN catalog', async () => {
    await expect(service.resolveCheckoutAddress('202', '20101')).resolves.toEqual({
      addressFormat: 'CURRENT', provinceCode: '202', provinceName: 'Hồ Chí Minh', districtCode: null, districtName: null, wardCode: '20101', wardName: 'Phường Chợ Quán',
    });
  });

  it('resolves and validates a legacy province, district and ward chain', async () => {
    await expect(service.resolveCheckoutAddress('202', '90750', 'LEGACY', '3695')).resolves.toEqual({
      addressFormat: 'LEGACY', provinceCode: '202', provinceName: 'Hồ Chí Minh',
      districtCode: '3695', districtName: 'Thành Phố Thủ Đức', wardCode: '90750', wardName: 'Phường Hiệp Bình',
    });
    await expect(service.resolveCheckoutAddress('202', '90750', 'LEGACY', '999')).rejects.toThrow('Quận/huyện không thuộc');
  });

  it('maps VietMap legacy suggestions to the GHN three-level catalog', async () => {
    const result = await (service as any).mapVietmapSuggestions([{
      ref_id: 'auto:new-ref', display: '12 Đường A, Hiệp Bình, Thủ Đức', name: '12 Đường A',
      data_old: {
        ref_id: 'auto:legacy-ref', display: '12 Đường A, Hiệp Bình, Thủ Đức', address: '12 Đường A',
        boundaries: [
          { type: 0, name: 'Hồ Chí Minh' },
          { type: 1, name: 'Thành Phố Thủ Đức' },
          { type: 2, name: 'Phường Hiệp Bình' },
        ],
      },
    }], 'LEGACY');
    expect(result).toEqual([{
      refId: 'auto:legacy-ref', display: '12 Đường A, Hiệp Bình, Thủ Đức', addressDetail: '12 Đường A', addressFormat: 'LEGACY',
      provinceCode: '202', provinceName: 'Hồ Chí Minh', districtCode: '3695', districtName: 'Thành Phố Thủ Đức',
      wardCode: '90750', wardName: 'Phường Hiệp Bình',
    }]);
  });

  it('rejects a ward that is not in GHN for the selected province', async () => {
    await expect(service.resolveCheckoutAddress('202', '999')).rejects.toThrow('Phường/xã không thuộc tỉnh/thành');
  });
});
