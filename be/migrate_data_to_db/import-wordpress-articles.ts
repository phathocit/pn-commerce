import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client as MinioClient } from 'minio';
import { PrismaClient } from '../generated/prisma/client';

type Taxon = { id: number; name: string; slug: string };
type ImageRef = { file: string; alt?: string | null; sourceUrl?: string | null; caption?: string | null };
type WpPost = {
  wordpressId: number; contentType: string; status: string; isIndexable: boolean;
  sourceUrl: string; sourcePath: string; canonicalUrl: string; title: string; slug: string;
  seoTitle?: string | null; seoDescription?: string | null; excerpt?: string | null;
  publishedAt?: string | null; modifiedAt?: string | null;
  categories: Taxon[]; tags: Taxon[]; featuredImage?: ImageRef | null;
  images?: ImageRef[]; contentMarkdown: string;
};
type ManifestRow = { wordpressId: number; sourcePath: string; canonicalUrl: string; sourceSlug: string; slug: string; status: 'created' | 'skipped-existing' | 'conflict' | 'failed' | 'excluded'; postId?: string; reason?: string };

const SOURCE_ROOT = process.env.WP_EXPORT_ROOT || '/tmp/vnxtech-wordpress-export';
const SOURCE_FILE = path.join(SOURCE_ROOT, 'wordpress-posts.json');
const MANIFEST_DIR = path.resolve('migrate_data_to_db');
const MANIFEST_FILE = path.join(MANIFEST_DIR, 'wordpress-article-import-manifest.json');
const EXCLUDED_IDS = new Set([2599]);
const apply = process.argv.includes('--apply');
const recordsJson = JSON.parse(readFileSync(SOURCE_FILE, 'utf8')) as { records: WpPost[] };
const allRecords = recordsJson.records;
if (!Array.isArray(allRecords)) throw new Error('JSON nguồn không có records array.');

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) throw new Error('Thiếu DATABASE_URL trong môi trường DEV.');
const parsedDbUrl = new URL(dbUrl);
if (decodeURIComponent(parsedDbUrl.pathname.slice(1)) !== 'vnxtech_staging' || decodeURIComponent(parsedDbUrl.username) !== 'vnxtech_staging') {
  throw new Error('Import bị chặn: target không phải DB DEV đã xác nhận (vnxtech_staging).');
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl }) });
const minio = new MinioClient({
  endPoint: process.env.MINIO_ENDPOINT!,
  port: Number(process.env.MINIO_PORT || 9000),
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY!,
  secretKey: process.env.MINIO_SECRET_KEY!,
});
const bucket = process.env.MINIO_BUCKET!;
if (!bucket) throw new Error('Thiếu MINIO_BUCKET trong môi trường DEV.');

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const targetSlug = (record: WpPost) => {
  if (slugPattern.test(record.slug)) return record.slug;
  return record.title.replace(/[đĐ]/g, (letter) => letter === 'đ' ? 'd' : 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
};
const safeSourcePath = (relative: string) => {
  const resolved = path.resolve(SOURCE_ROOT, relative);
  if (!resolved.startsWith(`${path.resolve(SOURCE_ROOT)}${path.sep}`)) throw new Error(`Đường dẫn ảnh vượt khỏi export: ${relative}`);
  if (!existsSync(resolved)) throw new Error(`Thiếu file ảnh: ${relative}`);
  return resolved;
};
const mimeFor = (filename: string) => ({ '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }[path.extname(filename).toLowerCase()] || 'application/octet-stream');
const sha = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 12);

function inlineNodes(input: string, post: WpPost, inlineImageKeys: Map<string, string>, imageCounter: { value: number }): any[] {
  const out: any[] = [];
  const pattern = /!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)|\[([^\]]+)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*(.+?)\*|_(.+?)_|`([^`]+)`/g;
  let offset = 0;
  for (const match of input.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > offset) out.push({ type: 'text', text: input.slice(offset, index) });
    if (match[1] !== undefined) {
      const relative = match[2].replace(/^<|>$/g, '');
      const key = inlineImageKeys.get(relative);
      if (key) {
        imageCounter.value += 1;
        out.push({ type: 'image', attrs: { src: `/media/${key}`, alt: match[1].trim() || `${post.title} — hình minh họa ${imageCounter.value}`, title: match[3] || null, width: null, height: null } });
      }
    } else if (match[4] !== undefined) {
      const href = match[5];
      const content = inlineNodes(match[4], post, inlineImageKeys, imageCounter);
      for (const node of content) if (node.type === 'text') node.marks = [...(node.marks || []), { type: 'link', attrs: { href, target: /^https?:/i.test(href) ? '_blank' : null, rel: 'noopener noreferrer nofollow' } }];
      out.push(...content);
    } else {
      const value = match[7] ?? match[8] ?? match[9] ?? match[10] ?? match[11] ?? match[12];
      const type = match[7] || match[8] ? 'bold' : match[9] ? 'strike' : match[10] || match[11] ? 'italic' : 'code';
      out.push(...inlineNodes(value, post, inlineImageKeys, imageCounter).map((node) => node.type === 'text' ? { ...node, marks: [...(node.marks || []), { type }] } : node));
    }
    offset = index + match[0].length;
  }
  if (offset < input.length) out.push({ type: 'text', text: input.slice(offset) });
  return out.filter((node) => node.type !== 'text' || node.text.length > 0);
}

function parseMarkdown(markdown: string, post: WpPost, imageKeys: Map<string, string>): any {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const nodes: any[] = [];
  const imageCounter = { value: 0 };
  const paragraph = (text: string) => ({ type: 'paragraph', attrs: { textAlign: null }, content: inlineNodes(text.replace(/\s*\\\s*$/g, ''), post, imageKeys, imageCounter) });
  const parseBlocks = (inputLines: string[]): any[] => {
    const result: any[] = [];
    let i = 0;
    while (i < inputLines.length) {
      const line = inputLines[i].trim();
      if (!line) { i++; continue; }
      if (/^```/.test(line)) {
        i++; const code: string[] = [];
        while (i < inputLines.length && !/^\s*```/.test(inputLines[i])) code.push(inputLines[i++]);
        if (i < inputLines.length) i++;
        result.push({ type: 'codeBlock', content: [{ type: 'text', text: code.join('\n') }] }); continue;
      }
      const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
      if (heading) { result.push({ type: 'heading', attrs: { level: Math.max(2, Math.min(4, (line.match(/^#+/)?.[0].length || 2))) }, content: inlineNodes(heading[1], post, imageKeys, imageCounter) }); i++; continue; }
      if (/^(?:---+|___+|\*\s*\*\s*\*)$/.test(line)) { result.push({ type: 'horizontalRule' }); i++; continue; }
      if (/^>\s?/.test(line)) {
        const quote: string[] = [];
        while (i < inputLines.length && /^\s*>/.test(inputLines[i])) quote.push(inputLines[i++].replace(/^\s*>\s?/, ''));
        result.push({ type: 'blockquote', content: parseBlocks(quote) }); continue;
      }
      if (/^\|/.test(line)) {
        const rows: string[][] = [];
        while (i < inputLines.length && (!inputLines[i].trim() || /^\s*\|/.test(inputLines[i]))) {
          const raw = inputLines[i++].trim();
          if (!raw) continue;
          const cells = raw.replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
          if (cells.length && cells.some(Boolean) && !cells.every((cell) => /^:?-{2,}:?$/.test(cell))) rows.push(cells);
        }
        if (rows.length) result.push({ type: 'table', content: rows.map((row, ri) => ({ type: 'tableRow', content: row.map((cell) => ({ type: ri === 0 ? 'tableHeader' : 'tableCell', content: [paragraph(cell)] })) })) });
        continue;
      }
      const listMatch = line.match(/^\s*([-*+] |\d+[.)] )/);
      if (listMatch) {
        const ordered = /^\d/.test(listMatch[1]);
        const items: any[] = [];
        while (i < inputLines.length && /^\s*(?:[-*+] |\d+[.)] )/.test(inputLines[i])) {
          const raw = inputLines[i++].trim();
          items.push({ type: 'listItem', content: [paragraph(raw.replace(/^(?:[-*+] |\d+[.)] )/, ''))] });
          while (i < inputLines.length && /^\s*$/.test(inputLines[i]) && i + 1 < inputLines.length && /^\s*(?:[-*+] |\d+[.)] )/.test(inputLines[i + 1])) i++;
        }
        result.push({ type: ordered ? 'orderedList' : 'bulletList', ...(ordered ? { attrs: { start: Number.parseInt(listMatch[1], 10) || 1 } } : {}), content: items }); continue;
      }
      if (/^!\[/.test(line)) {
        const match = line.match(/^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)$/);
        if (match) { result.push(...inlineNodes(line, post, imageKeys, imageCounter)); i++; continue; }
      }
      const paragraphLines = [line]; i++;
      while (i < inputLines.length && inputLines[i].trim() && !/^(#{1,6}\s|>|```|\||[-*+] |\d+[.)] |(?:---+|___+|\*\s*\*\s\*))/.test(inputLines[i].trim())) paragraphLines.push(inputLines[i++].trim());
      result.push(paragraph(paragraphLines.join(' ')));
    }
    return result;
  };
  nodes.push(...parseBlocks(lines));
  return { type: 'doc', content: nodes.length ? nodes : [{ type: 'paragraph', attrs: { textAlign: null } }] };
}

function atomicJson(pathname: string, value: unknown) {
  mkdirSync(path.dirname(pathname), { recursive: true });
  const temp = `${pathname}.tmp`;
  writeFileSync(temp, JSON.stringify(value, null, 2));
  renameSync(temp, pathname);
}

async function main() {
  const source = allRecords.filter((record) => !EXCLUDED_IDS.has(record.wordpressId));
  if (source.some((record) => record.contentType !== 'post' || record.status !== 'published' || !record.isIndexable || !slugPattern.test(targetSlug(record)))) throw new Error('Nguồn có record ngoài phạm vi hoặc slug không hợp lệ.');
  for (const record of source) {
    if (!record.title?.trim() || !record.categories?.length || !record.contentMarkdown?.trim()) throw new Error(`Bài thiếu trường bắt buộc: ${record.wordpressId}`);
    for (const image of [record.featuredImage, ...(record.images || [])].filter(Boolean) as ImageRef[]) safeSourcePath(image.file);
  }

  await prisma.$connect();
  const [dbPosts, dbCategories, dbTags, author] = await Promise.all([
    prisma.post.findMany({ where: { slug: { in: source.map(targetSlug) } }, select: { id: true, slug: true } }),
    prisma.postCategory.findMany({ select: { id: true, name: true, slug: true, status: true, deletedAt: true } }),
    prisma.postTag.findMany({ select: { id: true, name: true, slug: true, status: true, deletedAt: true } }),
    prisma.user.findFirst({ where: { email: 'admin@vnxtech.vn', role: { roleName: 'ADMIN' }, status: 'ACTIVE', deletedAt: null }, select: { id: true } }),
  ]);
  if (!author) throw new Error('Không tìm thấy admin@vnxtech.vn đang hoạt động để gán tác giả.');

  const manifest: ManifestRow[] = existsSync(MANIFEST_FILE) ? JSON.parse(readFileSync(MANIFEST_FILE, 'utf8')) as ManifestRow[] : [];
  const priorByWpId = new Map(manifest.map((row) => [row.wordpressId, row]));
  const priorBySlug = new Map(manifest.filter((row) => row.postId).map((row) => [row.slug, row]));
  const postsBySlug = new Map(dbPosts.map((row) => [row.slug!, row]));
  const categoryBySlug = new Map(dbCategories.map((row) => [row.slug, row]));
  const tagBySlug = new Map(dbTags.map((row) => [row.slug, row]));
  const categorySource = new Map<string, Taxon>();
  const tagSource = new Map<string, Taxon>();
  for (const record of source) {
    for (const category of record.categories) categorySource.set(category.slug, category);
    for (const tag of record.tags || []) tagSource.set(tag.slug, tag);
  }
  const categoryConflicts = [...categorySource.values()].filter((item) => { const db = categoryBySlug.get(item.slug); return db && (db.status !== 'ACTIVE' || db.deletedAt); });
  const tagConflicts = [...tagSource.values()].filter((item) => { const db = tagBySlug.get(item.slug); return db && (db.status !== 'ACTIVE' || db.deletedAt); });
  if (categoryConflicts.length || tagConflicts.length) throw new Error(`Taxonomy trùng nhưng inactive/deleted; dừng an toàn. categories=${categoryConflicts.map((x) => x.slug).join(',')} tags=${tagConflicts.map((x) => x.slug).join(',')}`);

  const conflicts = source.filter((record) => {
    const existing = postsBySlug.get(record.slug);
    const known = priorByWpId.get(record.wordpressId);
    return existing && !(known?.status === 'created' && known.postId === existing.id);
  });
  const creates = source.filter((record) => !postsBySlug.has(targetSlug(record)));
  const categoryCreates = [...categorySource.values()].filter((item) => !categoryBySlug.has(item.slug));
  const tagCreates = [...tagSource.values()].filter((item) => !tagBySlug.has(item.slug));
  console.log(JSON.stringify({
    mode: apply ? 'APPLY' : 'DRY_RUN', database: parsedDbUrl.pathname.slice(1), sourceRecords: allRecords.length,
    excluded: [...EXCLUDED_IDS], eligible: source.length, existingDevPosts: dbPosts.length,
    createPosts: creates.length, alreadyImported: source.filter((record) => { const known = priorByWpId.get(record.wordpressId); return known?.status === 'created' && known.postId === postsBySlug.get(targetSlug(record))?.id; }).length,
    slugConflicts: conflicts.map((record) => ({ wordpressId: record.wordpressId, sourceSlug: record.slug, slug: targetSlug(record), existingPostId: postsBySlug.get(targetSlug(record))?.id })),
    categories: { source: categorySource.size, create: categoryCreates.length, reuse: categorySource.size - categoryCreates.length },
    tags: { source: tagSource.size, create: tagCreates.length, reuse: tagSource.size - tagCreates.length },
    author: 'admin@vnxtech.vn', missingSeoDescription: source.filter((record) => !record.seoDescription?.trim()).map((record) => record.wordpressId),
    referencedImages: source.reduce((sum, record) => sum + (record.featuredImage ? 1 : 0) + (record.images?.length || 0), 0),
    manifestFile: MANIFEST_FILE,
  }, null, 2));
  if (!apply) return;

  mkdirSync(MANIFEST_DIR, { recursive: true });
  const manifestMap = new Map(manifest.map((row) => [row.wordpressId, row]));
  for (const record of allRecords.filter((item) => EXCLUDED_IDS.has(item.wordpressId))) manifestMap.set(record.wordpressId, { wordpressId: record.wordpressId, sourcePath: record.sourcePath, canonicalUrl: record.canonicalUrl, sourceSlug: record.slug, slug: targetSlug(record), status: 'excluded', reason: 'Excluded by user instruction.' });
  for (const record of conflicts) manifestMap.set(record.wordpressId, { wordpressId: record.wordpressId, sourcePath: record.sourcePath, canonicalUrl: record.canonicalUrl, sourceSlug: record.slug, slug: targetSlug(record), status: 'conflict', postId: postsBySlug.get(targetSlug(record))?.id, reason: 'Slug already existed in DEV; preserved without overwrite.' });

  for (const item of categoryCreates) {
    const created = await prisma.postCategory.create({ data: { name: item.name, slug: item.slug, status: 'ACTIVE' } });
    categoryBySlug.set(item.slug, created);
  }
  for (const item of tagCreates) {
    const created = await prisma.postTag.create({ data: { name: item.name, slug: item.slug, status: 'ACTIVE' } });
    tagBySlug.set(item.slug, created);
  }

  for (const record of creates) {
    const existingManifest = manifestMap.get(record.wordpressId);
    if (existingManifest?.status === 'created' && existingManifest.postId) continue;
    try {
      const imageKeys = new Map<string, string>();
      const imageRefs = [record.featuredImage, ...(record.images || [])].filter(Boolean) as ImageRef[];
      for (const image of imageRefs) {
        const local = safeSourcePath(image.file);
        const key = `posts/wp-${record.wordpressId}/${path.basename(image.file)}`;
        imageKeys.set(image.file.replaceAll('\\', '/'), key);
        let exists = true;
        try { await minio.statObject(bucket, key); } catch { exists = false; }
        if (!exists) await minio.fPutObject(bucket, key, local, { 'Content-Type': mimeFor(local), 'Cache-Control': 'public, max-age=31536000, immutable' });
      }
      const content = parseMarkdown(record.contentMarkdown, record, imageKeys);
      const fallbackExcerpt = record.seoDescription?.trim() || record.excerpt?.trim() || null;
      const featuredKey = record.featuredImage ? imageKeys.get(record.featuredImage.file.replaceAll('\\', '/')) ?? null : null;
      const categoryIds = [...new Set(record.categories.map((item) => categoryBySlug.get(item.slug)?.id).filter(Boolean))] as string[];
      const tagIds = [...new Set((record.tags || []).map((item) => tagBySlug.get(item.slug)?.id).filter(Boolean))] as string[];
      const saved = await prisma.$transaction(async (tx) => {
        const post = await tx.post.create({ data: {
          title: record.title.trim(), slug: targetSlug(record), kind: 'ARTICLE', excerpt: fallbackExcerpt,
          content, featuredImageKey: featuredKey,
          featuredImageAlt: record.featuredImage?.alt?.trim() || `${record.title} — ảnh đại diện`,
          seoTitle: record.seoTitle?.trim() || record.title.trim(),
          seoDescription: record.seoDescription?.trim() || fallbackExcerpt,
          status: 'PUBLISHED', publishedAt: record.publishedAt ? new Date(record.publishedAt) : new Date(), authorId: author.id,
        } });
        if (categoryIds.length) await tx.postCategoryLink.createMany({ data: categoryIds.map((categoryId) => ({ postId: post.id, categoryId })) });
        if (tagIds.length) await tx.postTagLink.createMany({ data: tagIds.map((tagId) => ({ postId: post.id, tagId })) });
        return post;
      });
      const row: ManifestRow = { wordpressId: record.wordpressId, sourcePath: record.sourcePath, canonicalUrl: record.canonicalUrl, sourceSlug: record.slug, slug: targetSlug(record), status: 'created', postId: saved.id };
      manifestMap.set(record.wordpressId, row);
      atomicJson(MANIFEST_FILE, [...manifestMap.values()].sort((a, b) => a.wordpressId - b.wordpressId));
      console.log(`CREATED ${record.wordpressId} ${targetSlug(record)} ${saved.id}`);
    } catch (error) {
      const row: ManifestRow = { wordpressId: record.wordpressId, sourcePath: record.sourcePath, canonicalUrl: record.canonicalUrl, sourceSlug: record.slug, slug: targetSlug(record), status: 'failed', reason: error instanceof Error ? error.message : String(error) };
      manifestMap.set(record.wordpressId, row);
      atomicJson(MANIFEST_FILE, [...manifestMap.values()].sort((a, b) => a.wordpressId - b.wordpressId));
      console.error(`FAILED ${record.wordpressId} ${targetSlug(record)}: ${row.reason}`);
    }
  }
  atomicJson(MANIFEST_FILE, [...manifestMap.values()].sort((a, b) => a.wordpressId - b.wordpressId));
}

main().catch((error) => { console.error(error instanceof Error ? error.stack : error); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
