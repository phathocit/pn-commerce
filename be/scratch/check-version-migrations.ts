import 'dotenv/config';
import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  const v: any[] = await prisma.$queryRawUnsafe('SELECT version();');
  console.log('PG_VERSION:', v[0].version);

  const m: any[] = await prisma.$queryRawUnsafe(
    'SELECT id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count FROM _prisma_migrations ORDER BY started_at ASC;',
  );
  console.log('MIGRATIONS:', JSON.stringify(m, null, 2));

  await prisma.$disconnect();
}
main();
