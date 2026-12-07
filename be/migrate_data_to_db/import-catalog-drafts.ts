import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

type DraftRecord = {
  sourceStt: number;
  wordpressPostId: string;
  sourceUrl: string;
  payload: { name: string; slug: string; status: 'DRAFT' };
};
type Manifest = {
  format: 1;
  source: string;
  sourceSha256: string;
  importedAt: string;
  created: Array<DraftRecord & { productId: string }>;
};

const root = process.env.IMPORT_MANIFEST_DIR || __dirname;
const archivePath = process.env.IMPORT_ARCHIVE_PATH || join(__dirname, 'catalog-real-data.zip');
const manifestPath = join(root, 'catalog-import-manifest.json');
const archive = readFileSync(archivePath);
const sourceSha256 = createHash('sha256').update(archive).digest('hex');

function readZipMember(buffer: Buffer, memberName: string): Buffer {
  const eocdSignature = 0x06054b50;
  let eocd = -1;
  for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 65557); offset--) {
    if (buffer.readUInt32LE(offset) === eocdSignature) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error('Invalid ZIP: end directory not found');

  const entries = buffer.readUInt16LE(eocd + 10);
  let cursor = buffer.readUInt32LE(eocd + 16);
  for (let index = 0; index < entries; index++) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Invalid ZIP directory');
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (name === memberName) {
      if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Invalid ZIP member');
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = buffer.subarray(start, start + compressedSize);
      if (method === 0) return Buffer.from(compressed);
      if (method === 8) return inflateRawSync(compressed);
      throw new Error(`Unsupported ZIP compression method: ${method}`);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`ZIP member missing: ${memberName}`);
}

const records = JSON.parse(
  readZipMember(archive, 'catalog-real-data/draft-products.json').toString('utf8'),
) as DraftRecord[];
if (records.length !== 464) throw new Error(`Expected 464 import rows, found ${records.length}`);
if (new Set(records.map((row) => row.sourceStt)).size !== records.length) {
  throw new Error('Duplicate source STT in import payload');
}
if (new Set(records.map((row) => row.payload.slug)).size !== records.length) {
  throw new Error('Duplicate product slug in import payload');
}
for (const row of records) {
  if (!row.sourceStt || !row.wordpressPostId || !row.sourceUrl || !row.payload.name ||
      !row.payload.slug || row.payload.status !== 'DRAFT') {
    throw new Error(`Invalid minimal draft payload at source STT ${row.sourceStt}`);
  }
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

async function main() {
  const priorManifest = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest)
    : null;
  if (priorManifest && priorManifest.sourceSha256 !== sourceSha256) {
    throw new Error('Existing import manifest has a different source SHA; refusing to overwrite');
  }

  const slugs = records.map((row) => row.payload.slug);
  const existing = await prisma.product.findMany({
    where: { slug: { in: slugs } },
    select: { id: true, slug: true, name: true, status: true },
  });
  const bySlug = new Map(existing.map((product) => [product.slug, product]));
  const manifestByStt = new Map((priorManifest?.created ?? []).map((row) => [row.sourceStt, row]));
  const conflicts: string[] = [];
  const skipped: Array<DraftRecord & { productId: string }> = [];
  const pending: DraftRecord[] = [];

  for (const row of records) {
    const product = bySlug.get(row.payload.slug);
    if (!product) {
      pending.push(row);
      continue;
    }
    const imported = manifestByStt.get(row.sourceStt);
    if (imported?.productId === product.id && product.name === row.payload.name && product.status === 'DRAFT') {
      skipped.push({ ...row, productId: product.id });
    } else {
      conflicts.push(`${row.sourceStt}:${row.payload.slug}`);
    }
  }

  console.log(JSON.stringify({
    mode: process.argv.includes('--apply') ? 'apply' : 'dry-run',
    database: new URL(databaseUrl).host + new URL(databaseUrl).pathname,
    sourceSha256,
    sourceRows: records.length,
    pending: pending.length,
    skipped: skipped.length,
    conflicts,
  }, null, 2));

  if (conflicts.length) throw new Error(`${conflicts.length} slug conflicts; no products written`);
  if (!process.argv.includes('--apply')) return;

  const created = await prisma.$transaction(async (tx) => {
    const products: Array<DraftRecord & { productId: string }> = [];
    for (const row of pending) {
      const product = await tx.product.create({
        data: { name: row.payload.name, slug: row.payload.slug, status: 'DRAFT' },
        select: { id: true },
      });
      products.push({ ...row, productId: product.id });
    }
    return products;
  }, { timeout: 120_000, maxWait: 15_000 });

  const manifest: Manifest = {
    format: 1,
    source: 'catalog-real-data/draft-products.json',
    sourceSha256,
    importedAt: new Date().toISOString(),
    created: [...(priorManifest?.created ?? []), ...created],
  };
  const temporaryPath = `${manifestPath}.tmp`;
  writeFileSync(temporaryPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  renameSync(temporaryPath, manifestPath);

  console.log(JSON.stringify({ created: created.length, skipped: skipped.length, manifest: manifestPath }, null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
