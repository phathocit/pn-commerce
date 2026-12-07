import 'dotenv/config';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'minio';
import sharp from 'sharp';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const decode = (value: string) => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\\u0026/g, '&').replace(/\\\//g, '/');
const slugifyText = (value: string) => decode(value).replace(/&quot;/g, ' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function attr(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
  return match?.[2] ? decode(match[2]) : undefined;
}

function collectionProductUrl(html: string, pageUrl: string, slug: string): string {
  const found = new Set<string>();
  const patterns = [
    /https?:\\?\/\\?\/gearvn\.com\\?\/products\\?\/[^"'\\\s<>]+/gi,
    /https?:\/\/gearvn\.com\/products\/[^"'\s<>]+/gi,
    /href=["'](\/products\/[^"']+)["']/gi,
  ];
  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const raw = match[1] ?? match[0];
      try {
        const url = new URL(decode(raw), pageUrl);
        if (url.hostname.endsWith('gearvn.com') && url.pathname.startsWith('/products/')) found.add(`${url.origin}${url.pathname}`);
      } catch { /* ignore malformed page links */ }
    }
  }
  const links = [...found];
  const tokens = slug.split('-').filter((token) => token.length >= 2 && !['asus','lenovo','dell','samsung','intel','amd','kingston','logitech','tp','link','hp','lg','the','and'].includes(token));
  const strong = tokens.filter((token) => token.length >= 4 && /\d/.test(token));
  const scored = links.map((url) => {
    const path = decode(new URL(url).pathname).toLowerCase();
    const allStrongCodesPresent = strong.every((token) => path.includes(token));
    const score = allStrongCodesPresent ? strong.length * 8 + tokens.reduce((total, token) => total + (path.includes(token) ? (token.length >= 3 ? 2 : 1) : 0), 0) : 0;
    return { url, score };
  }).sort((a, b) => b.score - a.score || a.url.length - b.url.length);
  if (!scored.length || scored[0].score < (strong.length ? 8 : 4) || (scored[1]?.score === scored[0].score && !strong.length)) {
    throw new Error(`Could not resolve an exact GEARVN product page from ${pageUrl} for ${slug}`);
  }
  return scored[0].url;
}

async function pageForSource(sourceUrl: string, slug: string): Promise<{ url: string; html: string }> {
  const fetchPage = async (url: string) => {
    const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PNTECH-local-catalog/1.0)', Accept: 'text/html,application/xhtml+xml' }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Source returned HTTP ${response.status}: ${url}`);
    return response.text();
  };
  let pageUrl = sourceUrl;
  let html = await fetchPage(pageUrl);
  if (new URL(pageUrl).hostname.endsWith('gearvn.com') && new URL(pageUrl).pathname.startsWith('/collections/')) {
    pageUrl = collectionProductUrl(html, pageUrl, slug);
    await sleep(250);
    html = await fetchPage(pageUrl);
  }
  return { url: pageUrl, html };
}

function galleryImages(html: string, productName: string, slug: string): { url: string; alt: string }[] {
  const codeTokens = slug.split('-').filter((token) => (token.length >= 3 && /\d/.test(token)) || /^c\d{1,2}$/.test(token));
  const distinctions = slug.split('-').filter((token) => /^(?:black|white|silver|graphite|500gb|1tb|2tb|4tb|250gb|512gb)$/.test(token));
  const name = slugifyText(productName);
  const candidates = new Map<string, { url: string; alt: string; match: number }>();
  for (const tagMatch of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = tagMatch[0];
    const alt = attr(tag, 'alt') ?? '';
    const srcSet = attr(tag, 'imageSrcSet') ?? attr(tag, 'srcset');
    const src = attr(tag, 'src') ?? attr(tag, 'data-src') ?? attr(tag, 'data-original') ?? attr(tag, 'image') ?? srcSet?.split(',')[0]?.trim().split(/\s+/)[0];
    if (!src || !/^https?:\/\//i.test(src)) continue;
    const decodedUrl = decode(src).replace(/\\u0026/g, '&');
    if (!/\.(?:jpe?g|png|webp)(?:[?#]|$)/i.test(decodedUrl) && !/^(?:https?:)?\/\/(?:lh3\.googleusercontent\.com|image\.phongvu\.vn)\//i.test(decodedUrl)) continue;
    if (/logo|banner|empty[_-]?cart|placeholder|icon/i.test(`${decodedUrl} ${alt}`)) continue;
    const altText = slugifyText(alt);
    let match = 0;
    const compactAlt = altText.replace(/\s+/g, '');
    const exactCodes = codeTokens.every((token) => compactAlt.includes(token));
    const exactDistinction = distinctions.every((token) => compactAlt.includes(token) || slugifyText(decodedUrl).replace(/\s+/g, '').includes(token));
    if (exactCodes && exactDistinction && (codeTokens.length || distinctions.length)) match = 10;
    else {
      const tokens = name.split(' ').filter((token) => token.length > 2 && !['inch','full','size','with','from','intel','amd','asus','lenovo','dell','samsung','kingston','logitech','tp','link','hp','lg','series','gen'].includes(token));
      match = tokens.filter((token) => altText.includes(token) || compactAlt.includes(token.replace(/\s+/g, ''))).length;
      const required = Math.min(3, tokens.length);
      if (tokens.length && match >= required && exactDistinction) match += 2;
    }
    // The gallery alt text identifies the exact product; never use a merely similar item.
    if (match < (codeTokens.length || distinctions.length ? 5 : 4)) continue;
    const canonical = decodedUrl.replace(/_(?:compact|small|medium|large|grande|\d+x\d+)(?=\.[^.]+(?:[?#]|$))/i, '');
    if (!candidates.has(canonical)) candidates.set(canonical, { url: decodedUrl, alt, match });
  }
  return [...candidates.values()].sort((a, b) => b.match - a.match).slice(0, 4).map(({ url, alt }) => ({ url, alt }));
}

const supplementalImages = JSON.parse(readFileSync(resolve(__dirname, 'pntech-local-image-supplements.json'), 'utf8')) as Record<string, string[]>;

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const endpoint = process.env.MINIO_ENDPOINT;
  const bucket = process.env.MINIO_BUCKET;
  if (!databaseUrl || !endpoint || !bucket) throw new Error('DATABASE_URL, MINIO_ENDPOINT, and MINIO_BUCKET are required');
  const target = new URL(databaseUrl);
  if (target.pathname !== '/pntech' || !['127.0.0.1', 'localhost'].includes(target.hostname)) throw new Error('Refusing to modify a non-local or non-pntech database');
  if (!['127.0.0.1', 'localhost', 'minio'].includes(endpoint)) throw new Error('Refusing to upload to a non-local MinIO endpoint');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const minio = new Client({
    endPoint: endpoint,
    port: Number(process.env.MINIO_PORT ?? 9000),
    useSSL: process.env.MINIO_USE_SSL === 'true',
    accessKey: process.env.MINIO_ACCESS_KEY!,
    secretKey: process.env.MINIO_SECRET_KEY!,
  });
  const dryRun = process.argv.includes('--dry-run');
  try {
    const db = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (db[0]?.name !== 'pntech') throw new Error('Refusing: connected database is not pntech');
    if (!(await minio.bucketExists(bucket))) throw new Error(`Local MinIO bucket is missing: ${bucket}`);
    const products = await prisma.product.findMany({
      where: { status: 'PUBLISHED', deletedAt: null, slug: { not: { startsWith: 'pntech-demo-' } } },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { slug: 'asc' },
    });
    const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice('--only='.length).split(/[\s,]+/).filter(Boolean);
    const selectedProducts = only?.length ? products.filter((product) => only.includes(product.slug)) : products;
    const failures: string[] = [];
    let addedImages = 0;
    for (const product of selectedProducts) {
      if (product.images.length >= 3) continue;
      // Retailer URL is stored first, manufacturer URL second; extract directly to tolerate legacy accent encoding.
      const sourceUrls = [...(product.description ?? '').matchAll(/https?:\/\/[^\s)]+/g)].map((match) => decode(match[0]));
      const source = sourceUrls[0];
      if (!source) { failures.push(`${product.slug}: retailer source URL missing`); continue; }
      try {
        let productPage = source;
        let images: { url: string; alt: string }[] = [];
        try {
          const retailer = await pageForSource(source, product.slug);
          productPage = retailer.url;
          images = galleryImages(retailer.html, product.name, product.slug);
        } catch { /* fall back to the manufacturer page */ }
        const official = sourceUrls[1];
        if (images.length < 3 && official && official !== productPage) {
          try {
            await sleep(250);
            const response = await fetch(official, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PNTECH-local-catalog/1.0)', Accept: 'text/html,application/xhtml+xml' }, signal: AbortSignal.timeout(30000) });
            if (response.ok) {
              const extra = galleryImages(await response.text(), product.name, product.slug);
              const knownUrls = new Set(images.map((image) => image.url));
              images = [...images, ...extra.filter((image) => !knownUrls.has(image.url))].slice(0, 4);
            }
          } catch { /* retailer images may already be sufficient; retain source results */ }
        }
        const needed = Math.min(4, 3 - product.images.length);
        if (supplementalImages[product.slug]) {
          const knownUrls = new Set(images.map((image) => image.url));
          images = [...images, ...supplementalImages[product.slug].filter((url) => !knownUrls.has(url)).map((url) => ({ url, alt: product.name }))].slice(0, 8);
        }
        if (images.length < needed) throw new Error(`Only ${images.length} exact-model gallery images found on ${productPage}`);
        const known = new Set<string>();
        const ready: Buffer[] = [];
        const imageErrors: string[] = [];
        for (const image of images) {
          try {
            const response = await fetch(image.url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PNTECH-local-catalog/1.0)', Referer: productPage }, signal: AbortSignal.timeout(30000) });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const original = Buffer.from(await response.arrayBuffer());
            if (original.length < 2048 || original.length > 20 * 1024 * 1024) throw new Error(`invalid image size ${original.length}`);
            const hash = createHash('sha256').update(original).digest('hex');
            if (known.has(hash)) continue;
            known.add(hash);
            ready.push(await sharp(original, { limitInputPixels: 36_000_000 }).rotate().resize(1800, 1800, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88, effort: 4 }).toBuffer());
          } catch (error) {
            imageErrors.push(error instanceof Error ? error.message : String(error));
          }
          if (ready.length >= 4 - product.images.length) break;
        }
        if (ready.length < needed) throw new Error(`Could only download ${ready.length}/${needed} distinct images from the exact-model gallery${imageErrors.length ? ` (${imageErrors.join('; ')})` : ''}`);
        if (!dryRun) {
          for (const [offset, webp] of ready.slice(0, 4 - product.images.length).entries()) {
            const sortOrder = product.images.length + offset;
            const objectKey = `products/${product.slug}-${sortOrder + 1}-${randomUUID()}.webp`;
            await minio.putObject(bucket, objectKey, webp, webp.length, { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' });
            await prisma.productImage.create({ data: { productId: product.id, storageKey: objectKey, alt: `${product.name} product image ${sortOrder + 1}`, sortOrder } });
            addedImages++;
          }
        }
        if (dryRun) console.log(`${product.slug}: ${images.length} exact-model images (${productPage})`);
        await sleep(250);
      } catch (error) {
        failures.push(`${product.slug}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    console.log(JSON.stringify({ mode: dryRun ? 'dry-run' : 'uploaded', scanned: selectedProducts.length, addedImages, productsNeedingImages: selectedProducts.filter((x) => x.images.length < 3).length, failures }, null, 2));
    if (failures.length) process.exitCode = 2;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
