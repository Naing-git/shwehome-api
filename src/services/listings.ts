import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import type { AppDb } from '../db/index.js';
import {
  favorites,
  listingPhotos,
  listings,
  users,
  type ListingPhotoRow,
  type ListingRow,
  type UserRow,
} from '../db/schema.js';

export interface PublicUserDto {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl: string | null;
  bio: string | null;
  createdAt: string;
}

export interface ListingPhotoDto {
  id: string;
  url: string;
  caption: string | null;
  sortOrder: number;
  isCover: boolean;
}

export interface ListingSummaryDto {
  id: string;
  slug: string;
  title: string;
  titleMy: string | null;
  listingType: ListingRow['listingType'];
  propertyType: ListingRow['propertyType'];
  status: ListingRow['status'];
  priceMmk: number;
  rentPeriod: ListingRow['rentPeriod'];
  city: ListingRow['city'];
  township: string;
  address: string;
  bedrooms: number;
  bathrooms: number;
  areaSqft: number;
  floorLevel: number | null;
  furnishing: ListingRow['furnishing'];
  featured: boolean;
  viewsCount: number;
  coverPhotoUrl: string | null;
  photoCount: number;
  isFavorited: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListingDetailDto extends ListingSummaryDto {
  description: string;
  descriptionMy: string | null;
  latitude: number | null;
  longitude: number | null;
  amenities: string[];
  contactName: string;
  contactPhone: string;
  photos: ListingPhotoDto[];
  owner: {
    id: string;
    name: string;
    avatarUrl: string | null;
    bio: string | null;
    createdAt: string;
  };
  similarListings: ListingSummaryDto[];
}

export function serializeUser(user: UserRow): PublicUserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    avatarUrl: user.avatarUrl ?? null,
    bio: user.bio ?? null,
    createdAt: user.createdAt,
  };
}

function parseAmenities(jsonText: string): string[] {
  try {
    const parsed = JSON.parse(jsonText);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function mapPhoto(photo: ListingPhotoRow): ListingPhotoDto {
  return {
    id: photo.id,
    url: photo.url,
    caption: photo.caption ?? null,
    sortOrder: photo.sortOrder,
    isCover: photo.isCover === 1,
  };
}

export function hydrateListingSummaries(
  db: AppDb,
  rows: ListingRow[],
  currentUserId?: string,
): ListingSummaryDto[] {
  if (rows.length === 0) return [];

  const listingIds = rows.map((r) => r.id);

  const allPhotos = db
    .select()
    .from(listingPhotos)
    .where(inArray(listingPhotos.listingId, listingIds))
    .orderBy(asc(listingPhotos.sortOrder))
    .all();

  const photosByListing = new Map<string, ListingPhotoRow[]>();
  for (const photo of allPhotos) {
    const bucket = photosByListing.get(photo.listingId) ?? [];
    bucket.push(photo);
    photosByListing.set(photo.listingId, bucket);
  }

  const favoritedSet = new Set<string>();
  if (currentUserId) {
    const favRows = db
      .select({ listingId: favorites.listingId })
      .from(favorites)
      .where(
        and(eq(favorites.userId, currentUserId), inArray(favorites.listingId, listingIds)),
      )
      .all();
    for (const fav of favRows) {
      favoritedSet.add(fav.listingId);
    }
  }

  return rows.map((row) => {
    const photos = photosByListing.get(row.id) ?? [];
    const coverPhoto = photos.find((p) => p.isCover === 1) ?? photos[0];
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      titleMy: row.titleMy ?? null,
      listingType: row.listingType,
      propertyType: row.propertyType,
      status: row.status,
      priceMmk: row.priceMmk,
      rentPeriod: row.rentPeriod ?? null,
      city: row.city,
      township: row.township,
      address: row.address,
      bedrooms: row.bedrooms,
      bathrooms: row.bathrooms,
      areaSqft: row.areaSqft,
      floorLevel: row.floorLevel ?? null,
      furnishing: row.furnishing,
      featured: row.featured === 1,
      viewsCount: row.viewsCount,
      coverPhotoUrl: coverPhoto?.url ?? null,
      photoCount: photos.length,
      isFavorited: favoritedSet.has(row.id),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
}

export function hydrateListingDetail(
  db: AppDb,
  row: ListingRow,
  currentUserId?: string,
  includeSimilar: boolean = true,
): ListingDetailDto {
  const photos = db
    .select()
    .from(listingPhotos)
    .where(eq(listingPhotos.listingId, row.id))
    .orderBy(asc(listingPhotos.sortOrder))
    .all();

  const ownerRow = db.select().from(users).where(eq(users.id, row.userId)).get();

  let isFavorited = false;
  if (currentUserId) {
    const fav = db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, currentUserId), eq(favorites.listingId, row.id)))
      .get();
    isFavorited = Boolean(fav);
  }

  let similarListings: ListingSummaryDto[] = [];
  if (includeSimilar) {
    const similarRows = db
      .select()
      .from(listings)
      .where(
        and(
          eq(listings.status, 'active'),
          eq(listings.city, row.city),
          eq(listings.listingType, row.listingType),
          ne(listings.id, row.id),
        ),
      )
      .orderBy(desc(listings.featured), desc(listings.createdAt))
      .limit(4)
      .all();

    similarListings = hydrateListingSummaries(db, similarRows, currentUserId);
  }

  const coverPhoto = photos.find((p) => p.isCover === 1) ?? photos[0];

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    titleMy: row.titleMy ?? null,
    description: row.description,
    descriptionMy: row.descriptionMy ?? null,
    listingType: row.listingType,
    propertyType: row.propertyType,
    status: row.status,
    priceMmk: row.priceMmk,
    rentPeriod: row.rentPeriod ?? null,
    city: row.city,
    township: row.township,
    address: row.address,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    areaSqft: row.areaSqft,
    floorLevel: row.floorLevel ?? null,
    furnishing: row.furnishing,
    amenities: parseAmenities(row.amenitiesJson),
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    featured: row.featured === 1,
    viewsCount: row.viewsCount,
    coverPhotoUrl: coverPhoto?.url ?? null,
    photoCount: photos.length,
    isFavorited,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    photos: photos.map(mapPhoto),
    owner: {
      id: ownerRow?.id ?? row.userId,
      name: ownerRow?.name ?? row.contactName,
      avatarUrl: ownerRow?.avatarUrl ?? null,
      bio: ownerRow?.bio ?? null,
      createdAt: ownerRow?.createdAt ?? row.createdAt,
    },
    similarListings,
  };
}
