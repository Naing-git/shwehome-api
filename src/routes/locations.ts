import { Router } from 'express';
import { eq, sql } from 'drizzle-orm';
import { CITIES, CITY_SLUGS } from '../constants/domain.js';
import type { AppDb } from '../db/index.js';
import { listings } from '../db/schema.js';

export function createLocationsRouter(db: AppDb): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const counts = db
      .select({
        city: listings.city,
        listingType: listings.listingType,
        count: sql<number>`count(*)`,
      })
      .from(listings)
      .where(eq(listings.status, 'active'))
      .groupBy(listings.city, listings.listingType)
      .all();

    const stats = new Map<string, { sale: number; rent: number }>();
    for (const slug of CITY_SLUGS) {
      stats.set(slug, { sale: 0, rent: 0 });
    }
    for (const row of counts) {
      const entry = stats.get(row.city) ?? { sale: 0, rent: 0 };
      if (row.listingType === 'sale') {
        entry.sale = Number(row.count);
      } else {
        entry.rent = Number(row.count);
      }
      stats.set(row.city, entry);
    }

    const locations = CITY_SLUGS.map((slug) => {
      const config = CITIES[slug];
      const cityStats = stats.get(slug) ?? { sale: 0, rent: 0 };
      return {
        slug: config.slug,
        name: config.name,
        nameMy: config.nameMy,
        tagline: config.tagline,
        taglineMy: config.taglineMy,
        imageUrl: config.imageUrl,
        latitude: config.latitude,
        longitude: config.longitude,
        townships: [...config.townships],
        townshipsDetailed: config.townships.map((ts) => ({
          value: ts,
          labelEn: ts,
          labelMy: config.townshipLabelsMy[ts] ?? ts,
        })),
        activeCount: cityStats.sale + cityStats.rent,
        saleCount: cityStats.sale,
        rentCount: cityStats.rent,
      };
    });

    res.json({ locations });
  });

  return router;
}
