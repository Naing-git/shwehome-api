import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { createPrisma, type AppPrisma } from './index.js';
import { DEMO_PASSWORD, SEED_LISTINGS, SEED_USERS } from './seedData.js';
import { SEED_LISTINGS_MY } from './seedTranslationsMy.js';

export interface SeedResult {
  skipped: boolean;
  usersCreated: number;
  listingsCreated: number;
  photosCreated: number;
}

export async function seedDatabase(
  prisma: AppPrisma,
  options: { reset?: boolean } = {},
): Promise<SeedResult> {
  const { reset = false } = options;

  if (!reset) {
    const existingDemo = await prisma.user.findUnique({
      where: { email: 'demo@shwehome.mm' },
      select: { id: true },
    });
    if (existingDemo) {
      return { skipped: true, usersCreated: 0, listingsCreated: 0, photosCreated: 0 };
    }
  } else {
    await prisma.inquiry.deleteMany();
    await prisma.favorite.deleteMany();
    await prisma.listingPhoto.deleteMany();
    await prisma.listing.deleteMany();
    await prisma.user.deleteMany();
  }

  const now = Date.now();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const userIdsByKey = new Map<string, { id: string; name: string; phone: string }>();

  for (let i = 0; i < SEED_USERS.length; i++) {
    const u = SEED_USERS[i]!;
    const createdAt = new Date(now - (45 - i * 3) * 86_400_000);

    const created = await prisma.user.create({
      data: {
        name: u.name,
        email: u.email,
        passwordHash,
        phone: u.phone,
        avatarUrl: null,
        bio: u.bio,
        createdAt,
        updatedAt: createdAt,
      },
    });

    userIdsByKey.set(u.key, { id: created.id, name: created.name, phone: created.phone });
  }

  let photosCreated = 0;
  const listingIdsBySlug = new Map<string, string>();

  for (const item of SEED_LISTINGS) {
    const owner = userIdsByKey.get(item.ownerKey)!;
    const createdAt = new Date(now - item.daysAgo * 86_400_000);
    const myTranslation = SEED_LISTINGS_MY[item.slug];

    const created = await prisma.listing.create({
      data: {
        slug: item.slug,
        userId: owner.id,
        title: item.title,
        titleMy: myTranslation?.titleMy ?? null,
        description: item.description,
        descriptionMy: myTranslation?.descriptionMy ?? null,
        listingType: item.listingType,
        propertyType: item.propertyType,
        status: 'active',
        priceMmk: BigInt(item.priceMmk),
        rentPeriod: item.rentPeriod,
        city: item.city,
        township: item.township,
        address: item.address,
        latitude: item.latitude,
        longitude: item.longitude,
        bedrooms: item.bedrooms,
        bathrooms: item.bathrooms,
        areaSqft: item.areaSqft,
        floorLevel: item.floorLevel,
        furnishing: item.furnishing,
        amenitiesJson: JSON.stringify(item.amenities),
        contactName: owner.name,
        contactPhone: owner.phone,
        featured: item.featured,
        viewsCount: item.viewsCount,
        createdAt,
        updatedAt: createdAt,
        photos: {
          create: item.photos.map((photo, idx) => ({
            url: photo.url,
            caption: photo.caption,
            sortOrder: idx,
            isCover: idx === 0,
            createdAt,
          })),
        },
      },
    });

    listingIdsBySlug.set(item.slug, created.id);
    photosCreated += item.photos.length;
  }

  const demoUser = userIdsByKey.get('demo');
  if (demoUser) {
    const favSlugs = [
      'contemporary-4br-rc-house-73rd-street-chanayethazan',
      'newly-built-3br-detached-house-bago-township',
    ];
    for (const slug of favSlugs) {
      const targetId = listingIdsBySlug.get(slug);
      if (targetId) {
        await prisma.favorite.upsert({
          where: {
            userId_listingId: {
              userId: demoUser.id,
              listingId: targetId,
            },
          },
          update: {},
          create: {
            userId: demoUser.id,
            listingId: targetId,
            createdAt: new Date(now - 12 * 3_600_000),
          },
        });
      }
    }

    const demoCondoId = listingIdsBySlug.get('modern-3br-condo-golden-valley-bahan');
    const demoAptId = listingIdsBySlug.get('bright-2br-corner-apartment-sanchaung');
    if (demoCondoId) {
      await prisma.inquiry.create({
        data: {
          listingId: demoCondoId,
          senderUserId: userIdsByKey.get('kohtet')?.id ?? null,
          senderName: 'May Thu Aung',
          senderPhone: '+95 9 789 441 200',
          senderEmail: 'maythu@example.mm',
          message:
            'Mingalaba! Is this Golden Valley condo still available for viewing this Saturday afternoon? Also curious about monthly maintenance fees.',
          createdAt: new Date(now - 6 * 3_600_000),
        },
      });
    }
    if (demoAptId) {
      await prisma.inquiry.create({
        data: {
          listingId: demoAptId,
          senderUserId: null,
          senderName: 'Thura Zaw',
          senderPhone: '+95 9 421 553 890',
          senderEmail: null,
          message:
            'Hi Ko Aung Min, I am looking for a 1-year lease starting next month in Sanchaung. Can we schedule a quick walkthrough?',
          createdAt: new Date(now - 18 * 3_600_000),
        },
      });
    }
  }

  return {
    skipped: false,
    usersCreated: SEED_USERS.length,
    listingsCreated: SEED_LISTINGS.length,
    photosCreated,
  };
}

const isDirectExecution =
  process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectExecution) {
  const reset = process.argv.includes('--reset');
  const prisma = createPrisma(env.DATABASE_URL);
  seedDatabase(prisma, { reset })
    .then(async (result) => {
      if (result.skipped) {
        console.log('Seed skipped (demo data already exists). Pass --reset to wipe & re-seed.');
      } else {
        console.log(
          `Seeded ${result.usersCreated} users, ${result.listingsCreated} listings, and ${result.photosCreated} property photos.`,
        );
      }
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
