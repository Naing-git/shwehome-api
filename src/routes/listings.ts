import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import {
  AMENITIES,
  CITY_SLUGS,
  FURNISHING_OPTIONS,
  isValidTownship,
  LISTING_STATUSES,
  LISTING_TYPES,
  matchLocalizedLocationTerms,
  PROPERTY_TYPES,
  RENT_PERIODS,
  type PropertyType,
} from '../constants/domain.js';
import type { AppDb } from '../db/index.js';
import { favorites, inquiries, listingPhotos, listings } from '../db/schema.js';
import { hydrateListingDetail, hydrateListingSummaries } from '../services/listings.js';
import { AppError } from '../utils/errors.js';
import { getRequestLang, tApi } from '../utils/i18n.js';
import { generateListingSlug } from '../utils/slug.js';

const photoInputSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Photo URL is required')
    .refine(
      (val) => val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/uploads/'),
      'Photo URL must be an http(s) URL or uploaded /uploads/ path',
    ),
  caption: z.string().trim().max(200).nullable().optional(),
  isCover: z.boolean().optional(),
});

const baseListingSchema = z.object({
  title: z.string().trim().min(8, 'Title must be at least 8 characters').max(120),
  titleMy: z.string().trim().max(180).nullable().optional(),
  description: z.string().trim().min(20, 'Description must be at least 20 characters').max(5000),
  descriptionMy: z.string().trim().max(6000).nullable().optional(),
  listingType: z.enum(LISTING_TYPES),
  propertyType: z.enum(PROPERTY_TYPES),
  priceMmk: z.coerce.number().int().positive('Price must be greater than 0'),
  rentPeriod: z.enum(RENT_PERIODS).nullable().optional(),
  city: z.enum(CITY_SLUGS),
  township: z.string().trim().min(1, 'Township is required'),
  address: z.string().trim().min(5, 'Address must be at least 5 characters').max(250),
  latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
  longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
  bedrooms: z.coerce.number().int().min(0).max(30).default(0),
  bathrooms: z.coerce.number().int().min(0).max(30).default(0),
  areaSqft: z.coerce.number().int().positive('Area must be greater than 0').max(1000000),
  floorLevel: z.coerce.number().int().min(0).max(100).nullable().optional(),
  furnishing: z.enum(FURNISHING_OPTIONS).default('unfurnished'),
  amenities: z.array(z.enum(AMENITIES)).default([]),
  contactName: z.string().trim().min(2, 'Contact name is required').max(80),
  contactPhone: z.string().trim().min(6, 'Contact phone is required').max(30),
  featured: z.boolean().optional(),
  photos: z
    .array(photoInputSchema)
    .min(1, 'Please add at least 1 property photo')
    .max(10, 'Maximum 10 photos allowed'),
});

const createListingSchema = baseListingSchema.superRefine((data, ctx) => {
  if (!isValidTownship(data.city, data.township)) {
    ctx.addIssue({
      code: 'custom',
      path: ['township'],
      message: `Township '${data.township}' is not valid for city '${data.city}'`,
    });
  }
  if (data.listingType === 'sale' && data.rentPeriod != null) {
    ctx.addIssue({
      code: 'custom',
      path: ['rentPeriod'],
      message: 'Rent period must be null for sale listings',
    });
  }
});

const updateListingSchema = baseListingSchema
  .partial()
  .extend({
    status: z.enum(LISTING_STATUSES).optional(),
  });

const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  listingType: z.enum(LISTING_TYPES).optional(),
  city: z.enum(CITY_SLUGS).optional(),
  township: z.string().trim().optional(),
  propertyType: z.string().trim().optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  minBedrooms: z.coerce.number().int().nonnegative().optional(),
  minBathrooms: z.coerce.number().int().nonnegative().optional(),
  minArea: z.coerce.number().int().nonnegative().optional(),
  maxArea: z.coerce.number().int().positive().optional(),
  furnishing: z.enum(FURNISHING_OPTIONS).optional(),
  featured: z.enum(['true', 'false']).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc', 'area_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});

const inquirySchema = z.object({
  senderName: z.string().trim().min(2, 'Your name is required').max(80),
  senderPhone: z.string().trim().min(6, 'Your phone number is required').max(30),
  senderEmail: z
    .string()
    .trim()
    .email('Invalid email address')
    .or(z.literal(''))
    .nullable()
    .optional(),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
});

function getParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

function normalizePhotos(photos: z.infer<typeof photoInputSchema>[]) {
  let coverIndex = photos.findIndex((p) => p.isCover);
  if (coverIndex < 0) coverIndex = 0;

  return photos.map((photo, index) => ({
    url: photo.url,
    caption: photo.caption ?? null,
    sortOrder: index,
    isCover: index === coverIndex ? 1 : 0,
  }));
}

export function createListingsRouter(
  db: AppDb,
  requireAuth: RequestHandler,
  optionalAuth: RequestHandler,
): Router {
  const router = Router();

  // Public Search & Filter
  router.get('/', optionalAuth, (req, res) => {
    const query = listQuerySchema.parse(req.query);

    const conditions: SQL[] = [eq(listings.status, 'active')];

    if (query.listingType) {
      conditions.push(eq(listings.listingType, query.listingType));
    }
    if (query.city) {
      conditions.push(eq(listings.city, query.city));
    }
    if (query.township) {
      conditions.push(eq(listings.township, query.township));
    }
    if (query.propertyType) {
      const requested = query.propertyType
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is PropertyType => (PROPERTY_TYPES as readonly string[]).includes(s));
      if (requested.length === 1 && requested[0]) {
        conditions.push(eq(listings.propertyType, requested[0]));
      } else if (requested.length > 1) {
        conditions.push(inArray(listings.propertyType, requested));
      }
    }
    if (query.minPrice !== undefined) {
      conditions.push(gte(listings.priceMmk, query.minPrice));
    }
    if (query.maxPrice !== undefined) {
      conditions.push(lte(listings.priceMmk, query.maxPrice));
    }
    if (query.minBedrooms !== undefined) {
      conditions.push(gte(listings.bedrooms, query.minBedrooms));
    }
    if (query.minBathrooms !== undefined) {
      conditions.push(gte(listings.bathrooms, query.minBathrooms));
    }
    if (query.minArea !== undefined) {
      conditions.push(gte(listings.areaSqft, query.minArea));
    }
    if (query.maxArea !== undefined) {
      conditions.push(lte(listings.areaSqft, query.maxArea));
    }
    if (query.furnishing) {
      conditions.push(eq(listings.furnishing, query.furnishing));
    }
    if (query.featured === 'true') {
      conditions.push(eq(listings.featured, 1));
    } else if (query.featured === 'false') {
      conditions.push(eq(listings.featured, 0));
    }
    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q.toLowerCase()}%`;
      const rawPattern = `%${query.q}%`;
      const matched = matchLocalizedLocationTerms(query.q);
      const qClauses: SQL[] = [
        sql`lower(${listings.title}) LIKE ${pattern}`,
        sql`lower(${listings.description}) LIKE ${pattern}`,
        sql`COALESCE(${listings.titleMy}, '') LIKE ${rawPattern}`,
        sql`COALESCE(${listings.descriptionMy}, '') LIKE ${rawPattern}`,
        sql`lower(${listings.township}) LIKE ${pattern}`,
        sql`lower(${listings.address}) LIKE ${pattern}`,
      ];
      if (matched.cities.length > 0) {
        qClauses.push(inArray(listings.city, matched.cities));
      }
      if (matched.townships.length > 0) {
        qClauses.push(inArray(listings.township, matched.townships));
      }
      conditions.push(or(...qClauses)!);
    }

    const whereClause = and(...conditions);

    const countRow = db
      .select({ total: sql<number>`count(*)` })
      .from(listings)
      .where(whereClause)
      .get();
    const total = Number(countRow?.total ?? 0);

    const orderBy = (() => {
      switch (query.sort) {
        case 'price_asc':
          return [asc(listings.priceMmk), desc(listings.createdAt)];
        case 'price_desc':
          return [desc(listings.priceMmk), desc(listings.createdAt)];
        case 'area_desc':
          return [desc(listings.areaSqft), desc(listings.createdAt)];
        case 'newest':
        default:
          return [desc(listings.featured), desc(listings.createdAt)];
      }
    })();

    const offset = (query.page - 1) * query.limit;
    const rows = db
      .select()
      .from(listings)
      .where(whereClause)
      .orderBy(...orderBy)
      .limit(query.limit)
      .offset(offset)
      .all();

    const data = hydrateListingSummaries(db, rows, req.authUser?.id);

    res.json({
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    });
  });

  // Public Detail (by ID or Slug)
  router.get('/:idOrSlug', optionalAuth, (req, res) => {
    const lang = getRequestLang(req);
    const idOrSlug = getParam(req.params.idOrSlug);
    const existing = db
      .select()
      .from(listings)
      .where(or(eq(listings.id, idOrSlug), eq(listings.slug, idOrSlug)))
      .get();

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }

    // Only owner can view archived listings directly
    if (existing.status === 'archived' && req.authUser?.id !== existing.userId) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }

    db.update(listings)
      .set({ viewsCount: sql`${listings.viewsCount} + 1` })
      .where(eq(listings.id, existing.id))
      .run();

    const refreshed = db.select().from(listings).where(eq(listings.id, existing.id)).get()!;
    res.json({ listing: hydrateListingDetail(db, refreshed, req.authUser?.id, true) });
  });

  // Create Listing (Any authenticated account holder)
  router.post('/', requireAuth, (req, res) => {
    const input = createListingSchema.parse(req.body);
    const user = req.authUser!;
    const now = new Date().toISOString();
    const listingId = crypto.randomUUID();
    const slug = generateListingSlug(input.title);
    const rentPeriod = input.listingType === 'rent' ? (input.rentPeriod ?? 'month') : null;
    const normalizedPhotos = normalizePhotos(input.photos);

    db.transaction((tx) => {
      tx.insert(listings)
        .values({
          id: listingId,
          slug,
          userId: user.id,
          title: input.title,
          titleMy: input.titleMy ? input.titleMy : null,
          description: input.description,
          descriptionMy: input.descriptionMy ? input.descriptionMy : null,
          listingType: input.listingType,
          propertyType: input.propertyType,
          status: 'active',
          priceMmk: input.priceMmk,
          rentPeriod,
          city: input.city,
          township: input.township,
          address: input.address,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          bedrooms: input.propertyType === 'land' ? 0 : input.bedrooms,
          bathrooms: input.propertyType === 'land' ? 0 : input.bathrooms,
          areaSqft: input.areaSqft,
          floorLevel: input.floorLevel ?? null,
          furnishing: input.furnishing,
          amenitiesJson: JSON.stringify(Array.from(new Set(input.amenities))),
          contactName: input.contactName,
          contactPhone: input.contactPhone,
          featured: input.featured ? 1 : 0,
          viewsCount: 0,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      for (const photo of normalizedPhotos) {
        tx.insert(listingPhotos)
          .values({
            id: crypto.randomUUID(),
            listingId,
            url: photo.url,
            caption: photo.caption,
            sortOrder: photo.sortOrder,
            isCover: photo.isCover,
            createdAt: now,
          })
          .run();
      }
    });

    const created = db.select().from(listings).where(eq(listings.id, listingId)).get()!;
    res.status(201).json({ listing: hydrateListingDetail(db, created, user.id, false) });
  });

  // Update Listing (Owner only)
  router.patch('/:id', requireAuth, (req, res) => {
    const lang = getRequestLang(req);
    const id = getParam(req.params.id);
    const existing = db.select().from(listings).where(eq(listings.id, id)).get();
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }
    if (existing.userId !== req.authUser!.id) {
      throw new AppError(403, 'FORBIDDEN', tApi(lang, 'editForbidden'));
    }

    const input = updateListingSchema.parse(req.body);
    const nextCity = input.city ?? existing.city;
    const nextTownship = input.township ?? existing.township;
    if (!isValidTownship(nextCity, nextTownship)) {
      throw new AppError(400, 'VALIDATION_ERROR', tApi(lang, 'invalidTownship'), {
        township: [tApi(lang, 'invalidTownship')],
      });
    }

    const nextListingType = input.listingType ?? existing.listingType;
    const nextRentPeriod =
      nextListingType === 'sale'
        ? null
        : (input.rentPeriod !== undefined ? input.rentPeriod : existing.rentPeriod) ?? 'month';

    const now = new Date().toISOString();

    db.transaction((tx) => {
      tx.update(listings)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.titleMy !== undefined ? { titleMy: input.titleMy || null } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.descriptionMy !== undefined
            ? { descriptionMy: input.descriptionMy || null }
            : {}),
          ...(input.listingType !== undefined ? { listingType: input.listingType } : {}),
          ...(input.propertyType !== undefined ? { propertyType: input.propertyType } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.priceMmk !== undefined ? { priceMmk: input.priceMmk } : {}),
          rentPeriod: nextRentPeriod,
          city: nextCity,
          township: nextTownship,
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
          ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
          ...(input.bedrooms !== undefined ? { bedrooms: input.bedrooms } : {}),
          ...(input.bathrooms !== undefined ? { bathrooms: input.bathrooms } : {}),
          ...(input.areaSqft !== undefined ? { areaSqft: input.areaSqft } : {}),
          ...(input.floorLevel !== undefined ? { floorLevel: input.floorLevel } : {}),
          ...(input.furnishing !== undefined ? { furnishing: input.furnishing } : {}),
          ...(input.amenities !== undefined
            ? { amenitiesJson: JSON.stringify(Array.from(new Set(input.amenities))) }
            : {}),
          ...(input.contactName !== undefined ? { contactName: input.contactName } : {}),
          ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
          ...(input.featured !== undefined ? { featured: input.featured ? 1 : 0 } : {}),
          updatedAt: now,
        })
        .where(eq(listings.id, id))
        .run();

      if (input.photos) {
        const normalizedPhotos = normalizePhotos(input.photos);
        tx.delete(listingPhotos).where(eq(listingPhotos.listingId, id)).run();
        for (const photo of normalizedPhotos) {
          tx.insert(listingPhotos)
            .values({
              id: crypto.randomUUID(),
              listingId: id,
              url: photo.url,
              caption: photo.caption,
              sortOrder: photo.sortOrder,
              isCover: photo.isCover,
              createdAt: now,
            })
            .run();
        }
      }
    });

    const updated = db.select().from(listings).where(eq(listings.id, id)).get()!;
    res.json({ listing: hydrateListingDetail(db, updated, req.authUser!.id, false) });
  });

  // Delete Listing (Owner only)
  router.delete('/:id', requireAuth, (req, res) => {
    const lang = getRequestLang(req);
    const id = getParam(req.params.id);
    const existing = db.select().from(listings).where(eq(listings.id, id)).get();
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }
    if (existing.userId !== req.authUser!.id) {
      throw new AppError(403, 'FORBIDDEN', tApi(lang, 'deleteForbidden'));
    }

    db.delete(listings).where(eq(listings.id, id)).run();
    res.status(204).send();
  });

  // Favorite / Unfavorite
  router.post('/:id/favorite', requireAuth, (req, res) => {
    const id = getParam(req.params.id);
    const existing = db.select({ id: listings.id }).from(listings).where(eq(listings.id, id)).get();
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Listing not found');
    }

    db.insert(favorites)
      .values({
        userId: req.authUser!.id,
        listingId: id,
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing()
      .run();

    res.status(201).json({ favorited: true });
  });

  router.delete('/:id/favorite', requireAuth, (req, res) => {
    const id = getParam(req.params.id);
    db.delete(favorites)
      .where(and(eq(favorites.userId, req.authUser!.id), eq(favorites.listingId, id)))
      .run();

    res.json({ favorited: false });
  });

  // Public / Authenticated Inquiry Submission
  router.post('/:id/inquiries', optionalAuth, (req, res) => {
    const id = getParam(req.params.id);
    const existing = db.select({ id: listings.id }).from(listings).where(eq(listings.id, id)).get();
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Listing not found');
    }

    const input = inquirySchema.parse(req.body);
    const inquiryId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.insert(inquiries)
      .values({
        id: inquiryId,
        listingId: id,
        senderUserId: req.authUser?.id ?? null,
        senderName: input.senderName,
        senderPhone: input.senderPhone,
        senderEmail: input.senderEmail ? input.senderEmail : null,
        message: input.message,
        createdAt: now,
      })
      .run();

    res.status(201).json({
      inquiry: {
        id: inquiryId,
        listingId: id,
        senderName: input.senderName,
        senderPhone: input.senderPhone,
        senderEmail: input.senderEmail ? input.senderEmail : null,
        message: input.message,
        createdAt: now,
      },
    });
  });

  return router;
}
