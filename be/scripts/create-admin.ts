import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import * as argon2 from 'argon2';

async function bootstrap() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password || password.length < 16) {
    throw new Error('Set SEED_ADMIN_EMAIL and a SEED_ADMIN_PASSWORD of at least 16 characters before running this script.');
  }

  const app = await NestFactory.createApplicationContext(AppModule);
  const prisma = app.get(PrismaService);

  try {
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    let role = await prisma.role.findUnique({ where: { roleName: 'ADMIN' } });
    if (!role) {
      role = await prisma.role.create({
        data: { roleName: 'ADMIN', description: 'Administrator' },
      });
    }

    const admin = await prisma.user.upsert({
      where: { email },
      update: { passwordHash, roleId: role.id },
      create: {
        email,
        fullName: 'Administrator',
        passwordHash,
        roleId: role.id,
        status: 'ACTIVE',
      },
    });

    console.log('Admin account ready:', admin.email);
  } catch (error) {
    console.error('Error creating admin:', error);
  } finally {
    await app.close();
  }
}

bootstrap();
