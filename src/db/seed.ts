import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { env } from '../config/env.js';
import { createDb, type AppDb } from './index.js';
import { favorites, inquiries, listingPhotos, listings, users } from './schema.js';
import { DEMO_PASSWORD, SEED_LISTINGS, SEED_USERS } from './seedData.js';
import { SEED_LISTINGS_MY } from './seedTranslationsMy.js';

export interface SeedResult {
  skipped: boolean;
  usersCreated: number;
  listingsCreated: number;
  photosCreated: number;
}

export async function seedDatabase(
  db: AppDb,
  options: { reset?: boolean } = {},
): Promise<SeedResult> {
  const { reset = false } = options;

  if (!reset) {
    const existingDemo = db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, 'demo@shwehome.mm'))
      .get();
    if (existingDemo) {
      return { skipped: true, usersCreated: 0, listingsCreated: 0, photosCreated: 0 };
    }
  } else {
    db.delete(inquiries).run();
    db.delete(favorites).run();
    db.delete(listingPhotos).run();
    db.delete(listings).run();
    db.delete(users).run();
  }

  const now = Date.now();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const userIdsByKey = new Map<string, { id: string; name: string; phone: string }>();

  for (let i = 0; i < SEED_USERS.length; i++) {
    const u = SEED_USERS[i]!;
    const id = crypto.randomUUID();
    const createdAt = new Date(now - (45 - i * 3) * 86_400_000).toISOString();

    db.insert(users)
      .values({
        id,
        name: u.name,
        email: u.email,
        passwordHash,
        phone: u.phone,
        avatarUrl: null,
        bio: u.bio,
        createdAt,
        updatedAt: createdAt,
      })
      .run();

    userIdsByKey.set(u.key, { id, name: u.name, phone: u.phone });
  }

  let photosCreated = 0;
  const listingIdsBySlug = new Map<string, string>();

  for (const item of SEED_LISTINGS) {
    const owner = userIdsByKey.get(item.ownerKey)!;
    const listingId = crypto.randomUUID();
    const createdAt = new Date(now - item.daysAgo * 86_400_000).toISOString();
    const myTranslation = SEED_LISTINGS_MY[item.slug];

    db.insert(listings)
      .values({
        id: listingId,
        slug: item.slug,
        userId: owner.id,
        title: item.title,
        titleMy: myTranslation?.titleMy ?? null,
        description: item.description,
        descriptionMy: myTranslation?.descriptionMy ?? null,
        listingType: item.listingType,
        propertyType: item.propertyType,
        status: 'active',
        priceMmk: item.priceMmk,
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
        featured: item.featured ? 1 : 0,
        viewsCount: item.viewsCount,
        createdAt,
        updatedAt: createdAt,
      })
      .run();

    listingIdsBySlug.set(item.slug, listingId);

    item.photos.forEach((photo, idx) => {
      db.insert(listingPhotos)
        .values({
          id: crypto.randomUUID(),
          listingId,
          url: photo.url,
          caption: photo.caption,
          sortOrder: idx,
          isCover: idx === 0 ? 1 : 0,
          createdAt,
        })
        .run();
      photosCreated += 1;
    });
  }

  // Seed sample favorites & inquiries for the demo account so the dashboard has realistic data
  const demoUser = userIdsByKey.get('demo');
  if (demoUser) {
    const favSlugs = [
      'contemporary-4br-rc-house-73rd-street-chanayethazan',
      'newly-built-3br-detached-house-bago-township',
    ];
    for (const slug of favSlugs) {
      const targetId = listingIdsBySlug.get(slug);
      if (targetId) {
        db.insert(favorites)
          .values({
            userId: demoUser.id,
            listingId: targetId,
            createdAt: new Date(now - 12 * 3_600_000).toISOString(),
          })
          .onConflictDoNothing()
          .run();
      }
    }

    const demoCondoId = listingIdsBySlug.get('modern-3br-condo-golden-valley-bahan');
    const demoAptId = listingIdsBySlug.get('bright-2br-corner-apartment-sanchaung');
    if (demoCondoId) {
      db.insert(inquiries)
        .values({
          id: crypto.randomUUID(),
          listingId: demoCondoId,
          senderUserId: userIdsByKey.get('kohtet')?.id ?? null,
          senderName: 'May Thu Aung',
          senderPhone: '+95 9 789 441 200',
          senderEmail: 'maythu@example.mm',
          message:
            'Mingalaba! Is this Golden Valley condo still available for viewing this Saturday afternoon? Also curious about monthly maintenance fees.',
          createdAt: new Date(now - 6 * 3_600_000).toISOString(),
        })
        .run();
    }
    if (demoAptId) {
      db.insert(inquiries)
        .values({
          id: crypto.randomUUID(),
          listingId: demoAptId,
          senderUserId: null,
          senderName: 'Thura Zaw',
          senderPhone: '+95 9 421 553 890',
          senderEmail: null,
          message:
            'Hi Ko Aung Min, I am looking for a 1-year lease starting next month in Sanchaung. Can we schedule a quick walkthrough?',
          createdAt: new Date(now - 18 * 3_600_000).toISOString(),
        })
        .run();
    }
  }

  return {
    skipped: false,
    usersCreated: SEED_USERS.length,
    listingsCreated: SEED_LISTINGS.length,
    photosCreated,
  };
}

// Run when invoked directly via `tsx src/db/seed.ts`
const isDirectExecution = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectExecution) {
  const reset = process.argv.includes('--reset');
  const { db, sqlite } = createDb(env.DATABASE_URL);
  seedDatabase(db, { reset })
    .then((result) => {
      if (result.skipped) {
        console.log('Seed skipped (demo data already exists). Pass --reset to wipe & re-seed.');
      } else {
        console.log(
          `Seeded ${result.usersCreated} users, ${result.listingsCreated} listings, and ${result.photosCreated} property photos.`,
        );
      }
      sqlite.close();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      sqlite.close();
      process.exit(1);
    });
}
