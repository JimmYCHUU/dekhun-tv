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

  // 3. Live channel and broadcast schedule.
  //
  // Deliberately seeded *before* the production guard below. Unlike the demo
  // accounts, this is editorial configuration rather than committed
  // credentials: it ships disabled, with no stream URL, and every live surface
  // is built to degrade to a designed off-air card. So the whole feature —
  // schedule rail, now-playing, up-next, the admin screens — is demonstrable
  // on a fresh install before anyone has decided what the real source is.
  await seedLiveChannel();

  // 4–5. Demo Editor and Reporter accounts.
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

/**
 * The station's day-part schedule.
 *
 * Gapless across 24 hours on purpose: with `airState: AUTO` the channel reads
 * as on air whenever a programme is running, so a schedule with holes would
 * make the feature appear broken at 03:00 rather than simply quiet.
 *
 * Times are Dhaka wall-clock. They are anchored to a fixed base date and
 * written with an explicit `+06:00` so the seed produces the same schedule
 * regardless of the machine's TZ — a `new Date('2026-01-01T07:00')` here would
 * be interpreted in the container's zone and silently shift the whole day.
 */
const BASE_DATE = '2026-01-01';

/** [startHH:MM, endHH:MM, bn, en, categorySlug, isRepeat] */
const DAY_PARTS: Array<
  [string, string, string, string, string | null, boolean]
> = [
  ['00:00', '06:00', 'সংবাদ পুনঃপ্রচার', 'News Replay', null, true],
  ['06:00', '07:00', 'সকালের খবর', 'Morning News', 'breaking-news', false],
  ['07:00', '08:30', 'সকালের বাংলাদেশ', 'Bangladesh This Morning', null, false],
  ['08:30', '09:00', 'ব্যবসা-বাণিজ্য', 'Business Today', 'business', false],
  ['09:00', '12:00', 'সংবাদ শিরোনাম', 'News Headlines', 'breaking-news', false],
  ['12:00', '13:00', 'দুপুরের সংবাদ', 'Midday News', 'breaking-news', false],
  ['13:00', '14:00', 'খেলার খবর', 'Sports Bulletin', 'sports', false],
  ['14:00', '17:00', 'সংবাদ শিরোনাম', 'News Headlines', 'breaking-news', false],
  ['17:00', '18:00', 'বিকেলের সংবাদ', 'Afternoon News', 'breaking-news', false],
  ['18:00', '19:00', 'আন্তর্জাতিক প্রতিদিন', 'The World Today', 'international', false],
  ['19:00', '20:00', 'সন্ধ্যার সংবাদ', 'Evening News', 'breaking-news', false],
  ['20:00', '21:00', 'রাজনীতির মাঠ', 'The Political Field', 'politics', false],
  ['21:00', '22:00', 'দেখুন সংবাদ রাত ৯টা', 'Dekhun News at Nine', 'breaking-news', false],
  ['22:00', '23:00', 'মুখোমুখি', 'Face to Face', 'politics', false],
  // Ends at midnight, so its base row belongs to the previous Dhaka day. This
  // is the slot that exercises the projection window's one-day lower bound: at
  // 23:30 it is the currently-playing programme.
  ['23:00', '24:00', 'রাতের খবর', 'Late News', 'breaking-news', false],
];

function dhaka(time: string): Date {
  const [h, m] = time.split(':').map(Number);
  // 24:00 is a legitimate end-of-day boundary but not a legal hour.
  const base = new Date(`${BASE_DATE}T00:00:00.000+06:00`);
  return new Date(base.getTime() + (h * 60 + m) * 60_000);
}

async function seedLiveChannel() {
  // `update: {}` is load-bearing. The container entrypoint re-runs this seed on
  // every start, so a populated `update` would silently overwrite whatever an
  // editor had configured in the CMS on the next deploy.
  const channel = await prisma.liveChannel.upsert({
    where: { slug: 'dekhun-tv' },
    update: {},
    create: {
      slug: 'dekhun-tv',
      titleBn: 'দেখুন টিভি লাইভ',
      titleEn: 'Dekhun TV Live',
      descriptionBn: 'দেখুন টিভির সরাসরি সম্প্রচার',
      descriptionEn: 'The Dekhun TV live broadcast',
      provider: 'HLS',
      isEnabled: false,
      airState: 'AUTO',
      isPrimary: true,
      offAirNoticeBn:
        'এই মুহূর্তে সরাসরি সম্প্রচার বন্ধ রয়েছে। নিচে আজকের অনুষ্ঠানসূচি দেখে নিন।',
      offAirNoticeEn:
        'We are off air right now. Today’s schedule is below.',
    },
  });
  console.log(`✅ Live channel: ${channel.slug} (enabled: ${channel.isEnabled})`);

  // No natural unique key exists for a recurring slot, and inventing a
  // `seedKey` column would put a seeding concern in the public schema. Seeding
  // only into an empty schedule is idempotent in effect and — more importantly
  // — never fights an editor who deliberately deleted a slot.
  const existing = await prisma.programme.count({
    where: { channelId: channel.id },
  });
  if (existing > 0) {
    console.log(`ℹ️  Schedule already has ${existing} slots — leaving it alone`);
    return;
  }

  const categories = await prisma.category.findMany({
    select: { id: true, slug: true },
  });
  const categoryId = (slug: string | null) =>
    slug ? (categories.find((c) => c.slug === slug)?.id ?? null) : null;

  await prisma.programme.createMany({
    data: DAY_PARTS.map(([from, to, titleBn, titleEn, slug, isRepeat]) => ({
      channelId: channel.id,
      titleBn,
      titleEn,
      startsAt: dhaka(from),
      endsAt: dhaka(to),
      recurrence: 'DAILY' as const,
      isRepeat,
      isPublished: true,
      categoryId: categoryId(slug),
    })),
  });

  // One weekly slot, deliberately landing inside the 14:00–17:00 rolling block.
  // It exercises weekly recurrence *and* the latest-start-wins overlap rule in
  // seeded data, so both behaviours are visible without building a fixture.
  // 2026-01-02 is a Friday.
  await prisma.programme.create({
    data: {
      channelId: channel.id,
      titleBn: 'সপ্তাহের সেরা',
      titleEn: 'Week in Review',
      hostBn: 'তানভীর হাসান',
      hostEn: 'Tanvir Hasan',
      startsAt: new Date('2026-01-02T15:00:00.000+06:00'),
      endsAt: new Date('2026-01-02T16:00:00.000+06:00'),
      recurrence: 'WEEKLY',
      isPublished: true,
      categoryId: categoryId('politics'),
    },
  });

  console.log(`✅ Seeded ${DAY_PARTS.length + 1} schedule slots`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
