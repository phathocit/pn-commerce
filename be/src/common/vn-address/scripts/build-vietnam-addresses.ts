import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

interface ProvinceData {
  id: string;
  name: string;
}

interface WardData {
  id: string;
  name: string;
  provinceId: string;
}

interface NestedWard {
  id: string;
  name: string;
}

interface NestedProvince {
  id: string;
  name: string;
  children: NestedWard[];
}

const provincesPath = resolve(
  process.cwd(),
  'src/common/vn-address/data/provinces.json',
);

const wardsPath = resolve(
  process.cwd(),
  'src/common/vn-address/data/wards.json',
);

const outputPath = resolve(process.cwd(), 'generated/vietnam-addresses.json');

async function readJson<T>(path: string): Promise<T> {
  const content = await readFile(path, 'utf8');

  return JSON.parse(content) as T;
}

async function buildVietnamAddresses(): Promise<void> {
  const provinces = await readJson<ProvinceData[]>(provincesPath);

  const wards = await readJson<WardData[]>(wardsPath);

  if (!Array.isArray(provinces)) {
    throw new Error('provinces.json phải là một array');
  }

  if (!Array.isArray(wards)) {
    throw new Error('wards.json phải là một array');
  }

  const provinceMap = new Map<string, NestedProvince>();
  const wardIds = new Set<string>();

  for (const province of provinces) {
    if (!province.id || !province.name) {
      throw new Error(`Province không hợp lệ: ${JSON.stringify(province)}`);
    }

    if (provinceMap.has(province.id)) {
      throw new Error(`Province ID bị trùng: ${province.id}`);
    }

    provinceMap.set(province.id, {
      id: province.id,
      name: province.name,
      children: [],
    });
  }

  for (const ward of wards) {
    if (!ward.id || !ward.name || !ward.provinceId) {
      throw new Error(`Ward không hợp lệ: ${JSON.stringify(ward)}`);
    }

    if (wardIds.has(ward.id)) {
      throw new Error(`Ward ID bị trùng: ${ward.id}`);
    }

    wardIds.add(ward.id);

    const province = provinceMap.get(ward.provinceId);

    if (!province) {
      throw new Error(
        `Không tìm thấy province ${ward.provinceId} cho ward ${ward.id}`,
      );
    }

    province.children.push({
      id: ward.id,
      name: ward.name,
    });
  }

  const vietnamAddresses = Array.from(provinceMap.values());

  await mkdir(dirname(outputPath), {
    recursive: true,
  });

  await writeFile(
    outputPath,
    JSON.stringify(vietnamAddresses, null, 2),
    'utf8',
  );

  const totalWards = vietnamAddresses.reduce(
    (total, province) => total + province.children.length,
    0,
  );

  console.log(`Đã tạo: ${outputPath}`);
  console.log(`Tổng tỉnh/thành phố: ${vietnamAddresses.length}`);
  console.log(`Tổng phường/xã: ${totalWards}`);
}

void buildVietnamAddresses().catch((error: unknown) => {
  console.error('Không thể tạo vietnam-addresses.json');

  console.error(error instanceof Error ? error.message : String(error));

  process.exitCode = 1;
});
