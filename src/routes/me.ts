import { Router, type RequestHandler } from 'express';
import type { AppPrisma } from '../db/index.js';
import { hydrateListingSummaries } from '../services/listings.js';

export function createMeRouter(prisma: AppPrisma, requireAuth: RequestHandler): Router {
  const router = Router();

  router.use(requireAuth);

  // User's own listings across all statuses
  router.get('/listings', async (req, res) => {
    const userId = req.authUser!.id;
    const rows = await prisma.listing.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const data = await hydrateListingSummaries(prisma, rows, userId);
    res.json({ data });
  });

  // User's saved favorites
  router.get('/favorites', async (req, res) => {
    const userId = req.authUser!.id;
    const favRows = await prisma.favorite.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { listing: true },
    });

    const listingRows = favRows.map((f) => f.listing);
    const data = await hydrateListingSummaries(prisma, listingRows, userId);
    res.json({ data });
  });

  // Inquiries received across user's listings
  router.get('/inquiries', async (req, res) => {
    const userId = req.authUser!.id;
    const rows = await prisma.inquiry.findMany({
      where: {
        listing: { userId },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        listing: {
          select: {
            id: true,
            title: true,
            titleMy: true,
            slug: true,
            city: true,
            township: true,
            listingType: true,
          },
        },
      },
    });

    res.json({
      data: rows.map((row) => ({
        id: row.id,
        listingId: row.listingId,
        listingTitle: row.listing.title,
        listingTitleMy: row.listing.titleMy ?? null,
        listingSlug: row.listing.slug,
        listingCity: row.listing.city,
        listingTownship: row.listing.township,
        listingType: row.listing.listingType,
        senderName: row.senderName,
        senderPhone: row.senderPhone,
        senderEmail: row.senderEmail,
        message: row.message,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  });

  return router;
}
