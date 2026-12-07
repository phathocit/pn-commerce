import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

type SourceName = {
  local: string;
  en: string;
  slug: string;
};

type SourceProvince = {
  id: string;
  level: number;
  name: SourceName;
};

type SourceWard = {
  id: string;
  level: number;
  name: SourceName;
  parent: {
    id: string;
    name: SourceName;
  } | null;
};

type Province = {
  id: string;
  name: string;
};

type Ward = {
  id: string;
  name: string;
  provinceId: string;
};

const ROOT_DIR = resolve(process.cwd());

const SOURCE_DIR = resolve(ROOT_DIR, 'data/vietnam-address-source');

const OUTPUT_DIR = resolve(ROOT_DIR, 'src/common/vn-address/data');

const PROVINCE_SOURCE_FILE = resolve(SOURCE_DIR, 'provinces.json');

const WARD_SOURCE_FILE = resolve(SOURCE_DIR, 'wards.json');

const PROVINCE_OUTPUT_FILE = resolve(OUTPUT_DIR, 'provinces.json');

const WARD_OUTPUT_FILE = resolve(OUTPUT_DIR, 'wards.json');

async function readJson<T>(filePath: string): Promise<T> {
  const content = await readFile(filePath, 'utf-8');

  return JSON.parse(content) as T;
}

function generateProvinces(source: SourceProvince[]): Province[] {
  return source.map((province) => {
    if (!province.id) {
      throw new Error('Province is missing id');
    }

    if (!province.name?.local) {
      throw new Error(`Province ${province.id} is missing local name`);
    }

    return {
      id: province.id,
      name: province.name.local,
    };
  });
}

function generateWards(source: SourceWard[], provinceIds: Set<string>): Ward[] {
  return source.map((ward) => {
    if (!ward.id) {
      throw new Error('Ward is missing id');
    }

    if (!ward.name?.local) {
      throw new Error(`Ward ${ward.id} is missing local name`);
    }

    if (!ward.parent?.id) {
      throw new Error(`Ward ${ward.id} is missing parent province`);
    }

    if (!provinceIds.has(ward.parent.id)) {
      throw new Error(
        `Ward ${ward.id} references unknown province ${ward.parent.id}`,
      );
    }

    return {
      id: ward.id,
      name: ward.name.local,
      provinceId: ward.parent.id,
    };
  });
}

function ensureUniqueIds<T extends { id: string }>(
  items: T[],
  label: string,
): void {
  const ids = new Set<string>();

  for (const item of items) {
    if (ids.has(item.id)) {
      throw new Error(`Duplicate ${label} id: ${item.id}`);
    }

    ids.add(item.id);
  }
}

async function main() {
  console.log('Generating Vietnam administrative data...');

  const [sourceProvinces, sourceWards] = await Promise.all([
    readJson<SourceProvince[]>(PROVINCE_SOURCE_FILE),
    readJson<SourceWard[]>(WARD_SOURCE_FILE),
  ]);

  const provinces = generateProvinces(sourceProvinces);

  ensureUniqueIds(provinces, 'province');

  const provinceIds = new Set(provinces.map((province) => province.id));

  const wards = generateWards(sourceWards, provinceIds);

  ensureUniqueIds(wards, 'ward');

  await mkdir(OUTPUT_DIR, {
    recursive: true,
  });

  await Promise.all([
    writeFile(
      PROVINCE_OUTPUT_FILE,
      JSON.stringify(provinces, null, 2),
      'utf-8',
    ),

    writeFile(WARD_OUTPUT_FILE, JSON.stringify(wards, null, 2), 'utf-8'),
  ]);

  console.log('');
  console.log(`✓ Provinces: ${provinces.length}`);

  console.log(`✓ Wards: ${wards.length}`);

  console.log('');
  console.log(`✓ Generated: ${PROVINCE_OUTPUT_FILE}`);

  console.log(`✓ Generated: ${WARD_OUTPUT_FILE}`);
}

main().catch((error) => {
  console.error('Failed to generate Vietnam address data:', error);

  process.exit(1);
});
