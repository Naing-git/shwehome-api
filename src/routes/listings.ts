import { Router, type RequestHandler } from 'express';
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
import type { AppPrisma } from '../db/index.js';
import type { Prisma } from '../generated/prisma/client.js';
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

const updateListingSchema = baseListingSchema.partial().extend({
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
    isCover: index === coverIndex,
  }));
}

export function createListingsRouter(
  prisma: AppPrisma,
  requireAuth: RequestHandler,
  optionalAuth: RequestHandler,
): Router {
  const router = Router();

  // Public Search & Filter
  router.get('/', optionalAuth, async (req, res) => {
    const query = listQuerySchema.parse(req.query);

    const where: Prisma.ListingWhereInput = {
      status: 'active',
    };

    if (query.listingType) {
      where.listingType = query.listingType;
    }
    if (query.city) {
      where.city = query.city;
    }
    if (query.township) {
      where.township = query.township;
    }
    if (query.propertyType) {
      const requested = query.propertyType
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is PropertyType => (PROPERTY_TYPES as readonly string[]).includes(s));
      if (requested.length === 1 && requested[0]) {
        where.propertyType = requested[0];
      } else if (requested.length > 1) {
        where.propertyType = { in: requested };
      }
    }
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      where.priceMmk = {
        ...(query.minPrice !== undefined ? { gte: BigInt(query.minPrice) } : {}),
        ...(query.maxPrice !== undefined ? { lte: BigInt(query.maxPrice) } : {}),
      };
    }
    if (query.minBedrooms !== undefined) {
      where.bedrooms = { gte: query.minBedrooms };
    }
    if (query.minBathrooms !== undefined) {
      where.bathrooms = { gte: query.minBathrooms };
    }
    if (query.minArea !== undefined || query.maxArea !== undefined) {
      where.areaSqft = {
        ...(query.minArea !== undefined ? { gte: query.minArea } : {}),
        ...(query.maxArea !== undefined ? { lte: query.maxArea } : {}),
      };
    }
    if (query.furnishing) {
      where.furnishing = query.furnishing;
    }
    if (query.featured === 'true') {
      where.featured = true;
    } else if (query.featured === 'false') {
      where.featured = false;
    }
    if (query.q && query.q.length > 0) {
      const matched = matchLocalizedLocationTerms(query.q);
      const orClauses: Prisma.ListingWhereInput[] = [
        { title: { contains: query.q } },
        { description: { contains: query.q } },
        { titleMy: { contains: query.q } },
        { descriptionMy: { contains: query.q } },
        { township: { contains: query.q } },
        { address: { contains: query.q } },
      ];
      if (matched.cities.length > 0) {
        orClauses.push({ city: { in: matched.cities } });
      }
      if (matched.townships.length > 0) {
        orClauses.push({ township: { in: matched.townships } });
      }
      where.AND = [{ OR: orClauses }];
    }

    const orderBy: Prisma.ListingOrderByWithRelationInput[] = (() => {
      switch (query.sort) {
        case 'price_asc':
          return [{ priceMmk: 'asc' }, { createdAt: 'desc' }];
        case 'price_desc':
          return [{ priceMmk: 'desc' }, { createdAt: 'desc' }];
        case 'area_desc':
          return [{ areaSqft: 'desc' }, { createdAt: 'desc' }];
        case 'newest':
        default:
          return [{ featured: 'desc' }, { createdAt: 'desc' }];
      }
    })();

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      prisma.listing.count({ where }),
      prisma.listing.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
      }),
    ]);

    const data = await hydrateListingSummaries(prisma, rows, req.authUser?.id);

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
  router.get('/:idOrSlug', optionalAuth, async (req, res) => {
    const lang = getRequestLang(req);
    const idOrSlug = getParam(req.params.idOrSlug);
    const existing = await prisma.listing.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }

    if (existing.status === 'archived' && req.authUser?.id !== existing.userId) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }

    const refreshed = await prisma.listing.update({
      where: { id: existing.id },
      data: { viewsCount: { increment: 1 } },
    });

    res.json({
      listing: await hydrateListingDetail(prisma, refreshed, req.authUser?.id, true),
    });
  });

  // Create Listing (Any authenticated account holder)
  router.post('/', requireAuth, async (req, res) => {
    const input = createListingSchema.parse(req.body);
    const user = req.authUser!;
    const slug = generateListingSlug(input.title);
    const rentPeriod = input.listingType === 'rent' ? (input.rentPeriod ?? 'month') : null;
    const normalizedPhotos = normalizePhotos(input.photos);

    const created = await prisma.listing.create({
      data: {
        slug,
        userId: user.id,
        title: input.title,
        titleMy: input.titleMy ? input.titleMy : null,
        description: input.description,
        descriptionMy: input.descriptionMy ? input.descriptionMy : null,
        listingType: input.listingType,
        propertyType: input.propertyType,
        status: 'active',
        priceMmk: BigInt(input.priceMmk),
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
        featured: Boolean(input.featured),
        photos: {
          create: normalizedPhotos,
        },
      },
    });

    res.status(201).json({
      listing: await hydrateListingDetail(prisma, created, user.id, false),
    });
  });

  // Update Listing (Owner only)
  router.patch('/:id', requireAuth, async (req, res) => {
    const lang = getRequestLang(req);
    const id = getParam(req.params.id);
    const existing = await prisma.listing.findUnique({ where: { id } });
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

    const updated = await prisma.$transaction(async (tx) => {
      if (input.photos) {
        await tx.listingPhoto.deleteMany({ where: { listingId: id } });
      }

      return tx.listing.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.titleMy !== undefined ? { titleMy: input.titleMy || null } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.descriptionMy !== undefined
            ? { descriptionMy: input.descriptionMy || null }
            : {}),
          ...(input.listingType !== undefined ? { listingType: input.listingType } : {}),
          ...(input.propertyType !== undefined ? { propertyType: input.propertyType } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.priceMmk !== undefined ? { priceMmk: BigInt(input.priceMmk) } : {}),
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
          ...(input.featured !== undefined ? { featured: input.featured } : {}),
          ...(input.photos ? { photos: { create: normalizePhotos(input.photos) } } : {}),
        },
      });
    });

    res.json({
      listing: await hydrateListingDetail(prisma, updated, req.authUser!.id, false),
    });
  });

  // Delete Listing (Owner only)
  router.delete('/:id', requireAuth, async (req, res) => {
    const lang = getRequestLang(req);
    const id = getParam(req.params.id);
    const existing = await prisma.listing.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }
    if (existing.userId !== req.authUser!.id) {
      throw new AppError(403, 'FORBIDDEN', tApi(lang, 'deleteForbidden'));
    }

    await prisma.listing.delete({ where: { id } });
    res.status(204).send();
  });

  // Favorite / Unfavorite
  router.post('/:id/favorite', requireAuth, async (req, res) => {
    const lang = getRequestLang(req);
    const id = getParam(req.params.id);
    const existing = await prisma.listing.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }

    await prisma.favorite.upsert({
      where: {
        userId_listingId: {
          userId: req.authUser!.id,
          listingId: id,
        },
      },
      update: {},
      create: {
        userId: req.authUser!.id,
        listingId: id,
      },
    });

    res.status(201).json({ favorited: true });
  });

  router.delete('/:id/favorite', requireAuth, async (req, res) => {
    const id = getParam(req.params.id);
    await prisma.favorite.deleteMany({
      where: {
        userId: req.authUser!.id,
        listingId: id,
      },
    });

    res.json({ favorited: false });
  });

  // Public / Authenticated Inquiry Submission
  router.post('/:id/inquiries', optionalAuth, async (req, res) => {
    const lang = getRequestLang(req);
    const id = getParam(req.params.id);
    const existing = await prisma.listing.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', tApi(lang, 'listingNotFound'));
    }

    const input = inquirySchema.parse(req.body);
    const created = await prisma.inquiry.create({
      data: {
        listingId: id,
        senderUserId: req.authUser?.id ?? null,
        senderName: input.senderName,
        senderPhone: input.senderPhone,
        senderEmail: input.senderEmail ? input.senderEmail : null,
        message: input.message,
      },
    });

    res.status(201).json({
      inquiry: {
        id: created.id,
        listingId: created.listingId,
        senderName: created.senderName,
        senderPhone: created.senderPhone,
        senderEmail: created.senderEmail,
        message: created.message,
        createdAt: created.createdAt.toISOString(),
      },
    });
  });

  return router;
}
