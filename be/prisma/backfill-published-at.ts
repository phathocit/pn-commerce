import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './../generated/prisma/client';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');

const adapter = new PrismaPg({
  connectionString,
});
const prisma = new PrismaClient({ adapter });

async function main() {
  // NOTE: Backfilling published_at from created_at for legacy PUBLISHED products
  // that do not have published_at. Documented as replacement timestamp because
  // historical publish timestamp was not tracked prior to this contract.
  const result = await prisma.$executeRawUnsafe(`
    UPDATE "products"
    SET "published_at" = "created_at"
    WHERE "status" = 'PUBLISHED'
      AND "published_at" IS NULL;
  `);

  console.log(`Backfilled published_at for ${result} legacy published products.`);
}

main()
  .catch((e) => {
    console.error('Backfill error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
