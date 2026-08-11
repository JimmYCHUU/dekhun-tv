import { PrismaClient, Role } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const BCRYPT_ROUNDS = 12;

/** Default categories per SRS §5.5 */
const DEFAULT_CATEGORIES = [
  { nameBn: 'সদ্যখবর', nameEn: 'Breaking News', slug: 'breaking-news' },
  { nameBn: 'রাজনীতি', nameEn: 'Politics', slug: 'politics' },
  { nameBn: 'বিনোদন', nameEn: 'Entertainment', slug: 'entertainment' },
  { nameBn: 'খেলাধুলা', nameEn: 'Sports', slug: 'sports' },
  { nameBn: 'অর্থনীতি', nameEn: 'Business', slug: 'business' },
  { nameBn: 'আন্তর্জাতিক', nameEn: 'International', slug: 'international' },
];

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function main() {
  console.log('🌱 Seeding database...');

  // 1. Create default Super Admin (if not exists)
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@dekhuntv.com';

  // In production there is no default password. The previous fallback
  // ('Admin@2026!') is committed to this repository, and the container
  // entrypoint re-runs this seed on every start — so any deployment that had
  // not manually created an admin was reachable with published credentials.
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (IS_PRODUCTION && !adminPassword) {
    throw new Error(
      'ADMIN_PASSWORD must be set when seeding with NODE_ENV=production. ' +
        'Refusing to create a Super Admin with a default password.',
    );
  }

  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(
      adminPassword ?? 'Admin@2026!',
      BCRYPT_ROUNDS,
    );
    if (!adminPassword) {
      console.warn(
        '⚠️  Using the default development admin password. ' +
          'Set ADMIN_PASSWORD before exposing this instance to anyone.',
      );
    }
    await prisma.user.create({
      data: {
        name: 'Super Admin',
        email: adminEmail,
        passwordHash,
        role: Role.SUPER_ADMIN,
        isActive: true,
      },
    });
    console.log(`✅ Created Super Admin: ${adminEmail}`);
  } else {
    console.log(`ℹ️  Super Admin already exists: ${adminEmail}`);
  }

  // 2. Create default categories (if not exist)
  for (const cat of DEFAULT_CATEGORIES) {
    const existing = await prisma.category.findUnique({
      where: { slug: cat.slug },
    });

    if (!existing) {
      await prisma.category.create({
        data: {
          nameBn: cat.nameBn,
          nameEn: cat.nameEn,
          slug: cat.slug,
        },
      });
      console.log(`✅ Created category: ${cat.nameEn}`);
    } else {
      console.log(`ℹ️  Category already exists: ${cat.nameEn}`);
    }
  }

  // 3–4. Demo Editor and Reporter accounts.
  //
  // These exist purely so a fresh developer can exercise the RBAC paths. Their
  // passwords are committed to this repository, so they must never be created
  // on a production instance — the entrypoint runs this seed on every start,
  // which would silently reinstate them after any manual deletion.
  if (IS_PRODUCTION) {
    console.log('ℹ️  Skipping demo Editor/Reporter accounts (NODE_ENV=production)');
    console.log('🎉 Seed complete!');
    return;
  }

  const editorEmail = 'editor@dekhuntv.com';
  const existingEditor = await prisma.user.findUnique({
    where: { email: editorEmail },
  });

  if (!existingEditor) {
    const passwordHash = await bcrypt.hash('Editor@2026!', BCRYPT_ROUNDS);
    await prisma.user.create({
      data: {
        name: 'Demo Editor',
        email: editorEmail,
        passwordHash,
        role: Role.EDITOR,
        isActive: true,
      },
    });
    console.log(`✅ Created Editor: ${editorEmail}`);
  }

  const reporterEmail = 'reporter@dekhuntv.com';
  const existingReporter = await prisma.user.findUnique({
    where: { email: reporterEmail },
  });

  if (!existingReporter) {
    const passwordHash = await bcrypt.hash('Reporter@2026!', BCRYPT_ROUNDS);
    await prisma.user.create({
      data: {
        name: 'Demo Reporter',
        email: reporterEmail,
        passwordHash,
        role: Role.REPORTER,
        isActive: true,
      },
    });
    console.log(`✅ Created Reporter: ${reporterEmail}`);
  }

  console.log('🎉 Seed complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
