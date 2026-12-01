import { Router } from 'express';
import { CITIES, CITY_SLUGS } from '../constants/domain.js';
import type { AppPrisma } from '../db/index.js';

export function createLocationsRouter(prisma: AppPrisma): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const counts = await prisma.listing.groupBy({
      by: ['city', 'listingType'],
      where: { status: 'active' },
      _count: { _all: true },
    });

    const stats = new Map<string, { sale: number; rent: number }>();
    for (const slug of CITY_SLUGS) {
      stats.set(slug, { sale: 0, rent: 0 });
    }
    for (const row of counts) {
      const entry = stats.get(row.city) ?? { sale: 0, rent: 0 };
      if (row.listingType === 'sale') {
        entry.sale = row._count._all;
      } else {
        entry.rent = row._count._all;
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
