const { PrismaClient } = require('./generated/prisma/client');
const prisma = new PrismaClient();

async function run() {
  const user = await prisma.user.findFirst();
  console.log(user);
}

run().finally(() => prisma.$disconnect());
