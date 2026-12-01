import type { AppPrisma } from '../db/index.js';
import type { Listing, ListingPhoto, User } from '../generated/prisma/client.js';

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
  listingType: Listing['listingType'];
  propertyType: Listing['propertyType'];
  status: Listing['status'];
  priceMmk: number;
  rentPeriod: Listing['rentPeriod'];
  city: Listing['city'];
  township: string;
  address: string;
  bedrooms: number;
  bathrooms: number;
  areaSqft: number;
  floorLevel: number | null;
  furnishing: Listing['furnishing'];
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

export function serializeUser(user: User): PublicUserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    avatarUrl: user.avatarUrl ?? null,
    bio: user.bio ?? null,
    createdAt: user.createdAt.toISOString(),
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

function mapPhoto(photo: ListingPhoto): ListingPhotoDto {
  return {
    id: photo.id,
    url: photo.url,
    caption: photo.caption ?? null,
    sortOrder: photo.sortOrder,
    isCover: photo.isCover,
  };
}

export async function hydrateListingSummaries(
  prisma: AppPrisma,
  rows: Listing[],
  currentUserId?: string,
): Promise<ListingSummaryDto[]> {
  if (rows.length === 0) return [];

  const listingIds = rows.map((r) => r.id);

  const [allPhotos, favRows] = await Promise.all([
    prisma.listingPhoto.findMany({
      where: { listingId: { in: listingIds } },
      orderBy: { sortOrder: 'asc' },
    }),
    currentUserId
      ? prisma.favorite.findMany({
          where: { userId: currentUserId, listingId: { in: listingIds } },
          select: { listingId: true },
        })
      : Promise.resolve([]),
  ]);

  const photosByListing = new Map<string, ListingPhoto[]>();
  for (const photo of allPhotos) {
    const bucket = photosByListing.get(photo.listingId) ?? [];
    bucket.push(photo);
    photosByListing.set(photo.listingId, bucket);
  }

  const favoritedSet = new Set(favRows.map((f) => f.listingId));

  return rows.map((row) => {
    const photos = photosByListing.get(row.id) ?? [];
    const coverPhoto = photos.find((p) => p.isCover) ?? photos[0];
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      titleMy: row.titleMy ?? null,
      listingType: row.listingType,
      propertyType: row.propertyType,
      status: row.status,
      priceMmk: Number(row.priceMmk),
      rentPeriod: row.rentPeriod ?? null,
      city: row.city,
      township: row.township,
      address: row.address,
      bedrooms: row.bedrooms,
      bathrooms: row.bathrooms,
      areaSqft: row.areaSqft,
      floorLevel: row.floorLevel ?? null,
      furnishing: row.furnishing,
      featured: row.featured,
      viewsCount: row.viewsCount,
      coverPhotoUrl: coverPhoto?.url ?? null,
      photoCount: photos.length,
      isFavorited: favoritedSet.has(row.id),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function hydrateListingDetail(
  prisma: AppPrisma,
  row: Listing,
  currentUserId?: string,
  includeSimilar: boolean = true,
): Promise<ListingDetailDto> {
  const [photos, ownerRow, favRow, similarRows] = await Promise.all([
    prisma.listingPhoto.findMany({
      where: { listingId: row.id },
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.user.findUnique({ where: { id: row.userId } }),
    currentUserId
      ? prisma.favorite.findUnique({
          where: { userId_listingId: { userId: currentUserId, listingId: row.id } },
        })
      : Promise.resolve(null),
    includeSimilar
      ? prisma.listing.findMany({
          where: {
            status: 'active',
            city: row.city,
            listingType: row.listingType,
            id: { not: row.id },
          },
          orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
          take: 4,
        })
      : Promise.resolve([]),
  ]);

  const similarListings = includeSimilar
    ? await hydrateListingSummaries(prisma, similarRows, currentUserId)
    : [];

  const coverPhoto = photos.find((p) => p.isCover) ?? photos[0];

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
    priceMmk: Number(row.priceMmk),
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
    featured: row.featured,
    viewsCount: row.viewsCount,
    coverPhotoUrl: coverPhoto?.url ?? null,
    photoCount: photos.length,
    isFavorited: Boolean(favRow),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    photos: photos.map(mapPhoto),
    owner: {
      id: ownerRow?.id ?? row.userId,
      name: ownerRow?.name ?? row.contactName,
      avatarUrl: ownerRow?.avatarUrl ?? null,
      bio: ownerRow?.bio ?? null,
      createdAt: (ownerRow?.createdAt ?? row.createdAt).toISOString(),
    },
    similarListings,
  };
}
