require('dotenv').config();
const bcrypt = require('bcrypt');
const prisma = require('../src/config/prisma');

async function main() {
  // SEC-018: No default credentials — require explicit env vars
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME;

  if (!email || !password || !name) {
    throw new Error(
      'SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, and SEED_ADMIN_NAME must be set as environment variables. ' +
      'Refusing to seed with default credentials.'
    );
  }

  const existing = await prisma.account.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin account ${email} already exists, skipping seed.`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const account = await prisma.account.create({
    data: { email, passwordHash, name, role: 'super_admin', isActive: true },
  });

  console.log(`Seeded super admin: ${account.email} (${account.id})`);
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
