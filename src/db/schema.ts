import { sqliteTable, text, integer, real, primaryKey, index } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  phone: text('phone').notNull(),
  avatarUrl: text('avatar_url'),
  bio: text('bio'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const listings = sqliteTable(
  'listings',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    titleMy: text('title_my'),
    description: text('description').notNull(),
    descriptionMy: text('description_my'),
    listingType: text('listing_type', { enum: ['sale', 'rent'] }).notNull(),
    propertyType: text('property_type', {
      enum: ['condo', 'apartment', 'house', 'land', 'commercial'],
    }).notNull(),
    status: text('status', { enum: ['active', 'sold', 'rented', 'archived'] })
      .notNull()
      .default('active'),
    priceMmk: integer('price_mmk').notNull(),
    rentPeriod: text('rent_period', { enum: ['month', 'year'] }),
    city: text('city', { enum: ['yangon', 'mandalay', 'bago'] }).notNull(),
    township: text('township').notNull(),
    address: text('address').notNull(),
    latitude: real('latitude'),
    longitude: real('longitude'),
    bedrooms: integer('bedrooms').notNull().default(0),
    bathrooms: integer('bathrooms').notNull().default(0),
    areaSqft: integer('area_sqft').notNull(),
    floorLevel: integer('floor_level'),
    furnishing: text('furnishing', {
      enum: ['unfurnished', 'partially_furnished', 'fully_furnished'],
    })
      .notNull()
      .default('unfurnished'),
    amenitiesJson: text('amenities_json').notNull().default('[]'),
    contactName: text('contact_name').notNull(),
    contactPhone: text('contact_phone').notNull(),
    featured: integer('featured').notNull().default(0),
    viewsCount: integer('views_count').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_listings_search').on(
      table.status,
      table.listingType,
      table.city,
      table.township,
      table.propertyType,
    ),
    index('idx_listings_price').on(table.status, table.listingType, table.priceMmk),
    index('idx_listings_created').on(table.status, table.createdAt),
    index('idx_listings_user').on(table.userId, table.createdAt),
  ],
);

export const listingPhotos = sqliteTable(
  'listing_photos',
  {
    id: text('id').primaryKey(),
    listingId: text('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    caption: text('caption'),
    sortOrder: integer('sort_order').notNull().default(0),
    isCover: integer('is_cover').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_listing_photos_order').on(table.listingId, table.sortOrder)],
);

export const favorites = sqliteTable(
  'favorites',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    listingId: text('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.listingId] })],
);

export const inquiries = sqliteTable(
  'inquiries',
  {
    id: text('id').primaryKey(),
    listingId: text('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    senderUserId: text('sender_user_id').references(() => users.id, { onDelete: 'set null' }),
    senderName: text('sender_name').notNull(),
    senderPhone: text('sender_phone').notNull(),
    senderEmail: text('sender_email'),
    message: text('message').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_inquiries_listing').on(table.listingId, table.createdAt)],
);

export type UserRow = typeof users.$inferSelect;
export type ListingRow = typeof listings.$inferSelect;
export type ListingPhotoRow = typeof listingPhotos.$inferSelect;
export type InquiryRow = typeof inquiries.$inferSelect;
