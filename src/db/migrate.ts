import type Database from 'better-sqlite3';

export function initializeDatabase(sqlite: Database.Database): void {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone         TEXT NOT NULL,
      avatar_url    TEXT,
      bio           TEXT,
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS listings (
      id             TEXT PRIMARY KEY,
      slug           TEXT NOT NULL UNIQUE,
      user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title          TEXT NOT NULL,
      title_my       TEXT,
      description    TEXT NOT NULL,
      description_my TEXT,
      listing_type   TEXT NOT NULL CHECK (listing_type IN ('sale', 'rent')),
      property_type  TEXT NOT NULL CHECK (property_type IN ('condo', 'apartment', 'house', 'land', 'commercial')),
      status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'rented', 'archived')),
      price_mmk      INTEGER NOT NULL CHECK (price_mmk > 0),
      rent_period    TEXT CHECK (rent_period IN ('month', 'year') OR rent_period IS NULL),
      city           TEXT NOT NULL CHECK (city IN ('yangon', 'mandalay', 'bago')),
      township       TEXT NOT NULL,
      address        TEXT NOT NULL,
      latitude       REAL,
      longitude      REAL,
      bedrooms       INTEGER NOT NULL DEFAULT 0 CHECK (bedrooms >= 0),
      bathrooms      INTEGER NOT NULL DEFAULT 0 CHECK (bathrooms >= 0),
      area_sqft      INTEGER NOT NULL CHECK (area_sqft > 0),
      floor_level    INTEGER,
      furnishing     TEXT NOT NULL DEFAULT 'unfurnished' CHECK (furnishing IN ('unfurnished', 'partially_furnished', 'fully_furnished')),
      amenities_json TEXT NOT NULL DEFAULT '[]',
      contact_name   TEXT NOT NULL,
      contact_phone  TEXT NOT NULL,
      featured       INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
      views_count    INTEGER NOT NULL DEFAULT 0,
      created_at     TEXT NOT NULL,
      updated_at     TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_listings_search
      ON listings (status, listing_type, city, township, property_type);

    CREATE INDEX IF NOT EXISTS idx_listings_price
      ON listings (status, listing_type, price_mmk);

    CREATE INDEX IF NOT EXISTS idx_listings_created
      ON listings (status, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_listings_user
      ON listings (user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS listing_photos (
      id          TEXT PRIMARY KEY,
      listing_id  TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      url         TEXT NOT NULL,
      caption     TEXT,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      is_cover    INTEGER NOT NULL DEFAULT 0 CHECK (is_cover IN (0, 1)),
      created_at  TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_listing_photos_order
      ON listing_photos (listing_id, sort_order ASC);

    CREATE TABLE IF NOT EXISTS favorites (
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      listing_id  TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL,
      PRIMARY KEY (user_id, listing_id)
    );

    CREATE TABLE IF NOT EXISTS inquiries (
      id             TEXT PRIMARY KEY,
      listing_id     TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      sender_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      sender_name    TEXT NOT NULL,
      sender_phone   TEXT NOT NULL,
      sender_email   TEXT,
      message        TEXT NOT NULL,
      created_at     TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_inquiries_listing
      ON inquiries (listing_id, created_at DESC);
  `);

  // Safe additive migration for existing SQLite databases created prior to bilingual columns
  const columns = sqlite.prepare('PRAGMA table_info(listings)').all() as Array<{ name: string }>;
  const colNames = new Set(columns.map((c) => c.name));
  if (!colNames.has('title_my')) {
    sqlite.exec('ALTER TABLE listings ADD COLUMN title_my TEXT');
  }
  if (!colNames.has('description_my')) {
    sqlite.exec('ALTER TABLE listings ADD COLUMN description_my TEXT');
  }
}
