import 'dotenv/config';
import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not defined in environment');
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    // 1. PostgreSQL version
    const versionRes: any[] = await prisma.$queryRawUnsafe('SELECT version();');
    console.log('=== POSTGRESQL VERSION ===');
    console.log(versionRes[0]?.version);

    // 2. _prisma_migrations
    console.log('\n=== _PRISMA_MIGRATIONS ===');
    try {
      const migrations: any[] = await prisma.$queryRawUnsafe(
        'SELECT id, migration_name, started_at, finished_at, rolled_back_at, applied_steps_count FROM _prisma_migrations ORDER BY started_at ASC;'
      );
      console.table(migrations);
    } catch (e: any) {
      console.log('Error reading _prisma_migrations:', e.message);
    }

    // 3. Specific table columns check
    console.log('\n=== KEY TABLES AND COLUMNS CHECK ===');
    const tablesToCheck = [
      'products',
      'product_variants',
      'product_options',
      'product_option_values',
      'product_specifications',
      'product_variant_specifications',
      'specification_definitions',
      'specification_options',
      'specification_groups',
      'option_specification_mappings',
      'product_images',
      'categories',
      'seo_routes',
      'inventories'
    ];

    for (const table of tablesToCheck) {
      const cols: any[] = await prisma.$queryRawUnsafe(
        `SELECT column_name, data_type, is_nullable, column_default 
         FROM information_schema.columns 
         WHERE table_schema = 'public' AND table_name = '${table}'
         ORDER BY ordinal_position;`
      );
      if (cols.length === 0) {
        console.log(`Table "${table}": NOT FOUND in DB`);
      } else {
        console.log(`Table "${table}": FOUND (${cols.length} columns)`);
        const colNames = cols.map((c: any) => `${c.column_name} (${c.data_type}${c.is_nullable === 'YES' ? ', nullable' : ''})`).join(', ');
        console.log(`  Columns: ${colNames}`);
      }
    }

    // 4. Indexes check on key tables
    console.log('\n=== INDEXES CHECK ===');
    const indexes: any[] = await prisma.$queryRawUnsafe(
      `SELECT tablename, indexname, indexdef 
       FROM pg_indexes 
       WHERE schemaname = 'public' AND tablename IN (${tablesToCheck.map(t => `'${t}'`).join(',')})
       ORDER BY tablename, indexname;`
    );
    for (const idx of indexes) {
      console.log(`[${idx.tablename}] ${idx.indexname}: ${idx.indexdef}`);
    }

    // 5. Unique constraints and Foreign Keys
    console.log('\n=== CONSTRAINTS & FOREIGN KEYS ===');
    const constraints: any[] = await prisma.$queryRawUnsafe(
      `SELECT tc.table_name, tc.constraint_name, tc.constraint_type, kcu.column_name, ccu.table_name AS foreign_table_name, ccu.column_name AS foreign_column_name
       FROM information_schema.table_constraints AS tc
       JOIN information_schema.key_column_usage AS kcu
         ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
       LEFT JOIN information_schema.constraint_column_usage AS ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
       WHERE tc.table_schema = 'public' AND tc.table_name IN (${tablesToCheck.map(t => `'${t}'`).join(',')})
       ORDER BY tc.table_name, tc.constraint_type, tc.constraint_name;`
    );
    for (const c of constraints) {
      if (c.constraint_type === 'FOREIGN KEY') {
        console.log(`[FK] ${c.table_name}.${c.column_name} -> ${c.foreign_table_name}.${c.foreign_column_name} (${c.constraint_name})`);
      } else if (c.constraint_type === 'UNIQUE') {
        console.log(`[UNIQUE] ${c.table_name}.${c.column_name} (${c.constraint_name})`);
      }
    }

    // 6. Data row counts in key tables
    console.log('\n=== ROW COUNTS ===');
    for (const table of tablesToCheck) {
      try {
        const countRes: any[] = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS count FROM "${table}";`);
        console.log(`${table}: ${countRes[0]?.count} rows`);
      } catch {
        console.log(`${table}: TABLE NOT FOUND`);
      }
    }

    // 7. Check publishedAt statistics in products
    console.log('\n=== PRODUCTS published_at STATUS ===');
    const pubStatus: any[] = await prisma.$queryRawUnsafe(
      `SELECT status, 
              COUNT(*)::int AS total, 
              COUNT(published_at)::int AS has_published_at,
              COUNT(*) FILTER (WHERE published_at IS NULL)::int AS null_published_at
       FROM products 
       GROUP BY status;`
    );
    console.table(pubStatus);

  } finally {
    await prisma.$disconnect();
  }
}

main().catch(console.error);
