import { Router, type RequestHandler } from 'express';
import { desc, eq, inArray } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import { favorites, inquiries, listings } from '../db/schema.js';
import { hydrateListingSummaries } from '../services/listings.js';

export function createMeRouter(db: AppDb, requireAuth: RequestHandler): Router {
  const router = Router();

  router.use(requireAuth);

  // User's own listings across all statuses
  router.get('/listings', (req, res) => {
    const userId = req.authUser!.id;
    const rows = db
      .select()
      .from(listings)
      .where(eq(listings.userId, userId))
      .orderBy(desc(listings.createdAt))
      .all();

    const data = hydrateListingSummaries(db, rows, userId);
    res.json({ data });
  });

  // User's saved favorites
  router.get('/favorites', (req, res) => {
    const userId = req.authUser!.id;
    const favRows = db
      .select({
        listingId: favorites.listingId,
        createdAt: favorites.createdAt,
      })
      .from(favorites)
      .where(eq(favorites.userId, userId))
      .orderBy(desc(favorites.createdAt))
      .all();

    if (favRows.length === 0) {
      res.json({ data: [] });
      return;
    }

    const ids = favRows.map((f) => f.listingId);
    const listingRows = db.select().from(listings).where(inArray(listings.id, ids)).all();
    const byId = new Map(listingRows.map((l) => [l.id, l]));
    const orderedRows = ids
      .map((id) => byId.get(id))
      .filter((row): row is NonNullable<typeof row> => Boolean(row));

    const data = hydrateListingSummaries(db, orderedRows, userId);
    res.json({ data });
  });

  // Inquiries received across user's listings
  router.get('/inquiries', (req, res) => {
    const userId = req.authUser!.id;
    const rows = db
      .select({
        id: inquiries.id,
        listingId: inquiries.listingId,
        listingTitle: listings.title,
        listingTitleMy: listings.titleMy,
        listingSlug: listings.slug,
        listingCity: listings.city,
        listingTownship: listings.township,
        listingType: listings.listingType,
        senderName: inquiries.senderName,
        senderPhone: inquiries.senderPhone,
        senderEmail: inquiries.senderEmail,
        message: inquiries.message,
        createdAt: inquiries.createdAt,
      })
      .from(inquiries)
      .innerJoin(listings, eq(inquiries.listingId, listings.id))
      .where(eq(listings.userId, userId))
      .orderBy(desc(inquiries.createdAt))
      .all();

    res.json({ data: rows });
  });

  return router;
}
