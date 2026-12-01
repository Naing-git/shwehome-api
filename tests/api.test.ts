import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb, type DbContext } from '../src/db/index.js';
import { seedDatabase } from '../src/db/seed.js';
import { DEMO_PASSWORD } from '../src/db/seedData.js';

describe('ShweHome Property Portal API', () => {
  let dbCtx: DbContext;
  let uploadsDir: string;
  let app: ReturnType<typeof createApp>;
  let demoToken = '';
  let secondUserToken = '';
  let createdListingId = '';
  let createdListingSlug = '';

  beforeAll(async () => {
    dbCtx = createDb(':memory:');
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shwehome-uploads-'));
    await seedDatabase(dbCtx.db, { reset: true });
    app = createApp({ db: dbCtx.db, sqlite: dbCtx.sqlite, uploadsDir });
  });

  afterAll(() => {
    dbCtx.sqlite.close();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  it('GET /api/health returns ok and connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('GET /api/locations returns Yangon (8), Mandalay (5), Bago (5) with townships', async () => {
    const res = await request(app).get('/api/locations');
    expect(res.status).toBe(200);
    expect(res.body.locations).toHaveLength(3);

    const bySlug = new Map(res.body.locations.map((l: { slug: string }) => [l.slug, l]));
    expect((bySlug.get('yangon') as { activeCount: number }).activeCount).toBe(8);
    expect((bySlug.get('mandalay') as { activeCount: number }).activeCount).toBe(5);
    expect((bySlug.get('bago') as { activeCount: number }).activeCount).toBe(5);
  });

  it('Authenticates demo user and registers a new account', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'demo@shwehome.mm',
      password: DEMO_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();
    expect(loginRes.body.user.email).toBe('demo@shwehome.mm');
    expect(loginRes.body.user.passwordHash).toBeUndefined();
    demoToken = loginRes.body.token;

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Nyi Nyi',
      email: 'nyinyi@example.mm',
      password: 'Password123!',
      phone: '+95 9 111 222 333',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTruthy();
    secondUserToken = regRes.body.token;

    // Duplicate registration rejected with 409
    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Nyi Nyi Again',
      email: 'NYINYI@example.mm',
      password: 'Password123!',
      phone: '+95 9 111 222 333',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONFLICT');

    // Update profile
    const patchMe = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({ bio: 'Looking for investments in Bago' });
    expect(patchMe.status).toBe(200);
    expect(patchMe.body.user.bio).toBe('Looking for investments in Bago');
  });

  it('Public GET /api/listings supports multi-city, buy/rent, township, price, keyword & sort', async () => {
    const allRes = await request(app).get('/api/listings');
    expect(allRes.status).toBe(200);
    expect(allRes.body.meta.total).toBe(18);
    expect(allRes.body.data).toHaveLength(12);

    const bahanSale = await request(app).get(
      '/api/listings?listingType=sale&city=yangon&township=Bahan',
    );
    expect(bahanSale.status).toBe(200);
    expect(bahanSale.body.meta.total).toBe(1);
    expect(bahanSale.body.data[0].township).toBe('Bahan');

    const mandalayRent = await request(app).get('/api/listings?listingType=rent&city=mandalay');
    expect(mandalayRent.status).toBe(200);
    expect(mandalayRent.body.meta.total).toBe(2);

    const bagoSorted = await request(app).get('/api/listings?city=bago&sort=price_asc');
    expect(bagoSorted.status).toBe(200);
    const prices = bagoSorted.body.data.map((d: { priceMmk: number }) => d.priceMmk);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));

    const keywordRes = await request(app).get('/api/listings?q=Shwemawdaw');
    expect(keywordRes.status).toBe(200);
    expect(keywordRes.body.meta.total).toBe(1);
    expect(keywordRes.body.data[0].city).toBe('bago');
  });

  it('GET /api/listings/:slug returns ordered photos, similar listings & increments views', async () => {
    const first = await request(app).get('/api/listings/modern-3br-condo-golden-valley-bahan');
    expect(first.status).toBe(200);
    const initialViews = first.body.listing.viewsCount;
    expect(first.body.listing.photos.length).toBeGreaterThanOrEqual(3);
    expect(first.body.listing.similarListings.length).toBeGreaterThan(0);

    const second = await request(app).get('/api/listings/modern-3br-condo-golden-valley-bahan');
    expect(second.status).toBe(200);
    expect(second.body.listing.viewsCount).toBe(initialViews + 1);
  });

  it('Allows authenticated users to upload photos, create, update, enforce ownership & delete listings', async () => {
    // 1x1 valid PNG binary
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const pngBuffer = Buffer.from(pngBase64, 'base64');

    const uploadRes = await request(app)
      .post('/api/uploads/photos')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .attach('photos', pngBuffer, { filename: 'sample.png', contentType: 'image/png' });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.urls).toHaveLength(1);
    const uploadedUrl: string = uploadRes.body.urls[0];
    expect(uploadedUrl.startsWith('/uploads/')).toBe(true);

    // Static serving works
    const staticRes = await request(app).get(uploadedUrl);
    expect(staticRes.status).toBe(200);

    // Create listing as newly registered user (anyone with an account can post!)
    const createRes = await request(app)
      .post('/api/listings')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({
        title: 'Freshly Renovated 3BR Home in Bago Township',
        description:
          'Beautiful sunlit home with private garden, solar inverter power, and easy access to Bago town center.',
        listingType: 'sale',
        propertyType: 'house',
        priceMmk: 210_000_000,
        rentPeriod: null,
        city: 'bago',
        township: 'Bago Township',
        address: 'Main Garden Street, Bago Township',
        bedrooms: 3,
        bathrooms: 2,
        areaSqft: 1900,
        furnishing: 'partially_furnished',
        amenities: ['car_parking', 'solar_inverter', 'garden'],
        contactName: 'Nyi Nyi',
        contactPhone: '+95 9 111 222 333',
        photos: [{ url: uploadedUrl, caption: 'Exterior view', isCover: true }],
      });
    expect(createRes.status).toBe(201);
    createdListingId = createRes.body.listing.id;
    createdListingSlug = createRes.body.listing.slug;

    // Non-owner cannot edit or delete
    const forbiddenPatch = await request(app)
      .patch(`/api/listings/${createdListingId}`)
      .set('Authorization', `Bearer ${demoToken}`)
      .send({ status: 'sold' });
    expect(forbiddenPatch.status).toBe(403);

    const forbiddenDelete = await request(app)
      .delete(`/api/listings/${createdListingId}`)
      .set('Authorization', `Bearer ${demoToken}`);
    expect(forbiddenDelete.status).toBe(403);

    // Owner updates status to 'sold' -> hidden from public active search, visible in /api/me/listings
    const ownerPatch = await request(app)
      .patch(`/api/listings/${createdListingId}`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({ status: 'sold' });
    expect(ownerPatch.status).toBe(200);
    expect(ownerPatch.body.listing.status).toBe('sold');

    const myListings = await request(app)
      .get('/api/me/listings')
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(myListings.status).toBe(200);
    expect(myListings.body.data.some((l: { id: string }) => l.id === createdListingId)).toBe(true);

    // Delete as owner
    const delRes = await request(app)
      .delete(`/api/listings/${createdListingId}`)
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(delRes.status).toBe(204);

    const afterDelete = await request(app).get(`/api/listings/${createdListingSlug}`);
    expect(afterDelete.status).toBe(404);
  });

  it('Handles favorites and public inquiries end-to-end', async () => {
    const detail = await request(app).get('/api/listings/modern-3br-condo-golden-valley-bahan');
    const targetId: string = detail.body.listing.id;

    // Favorite as second user
    const favAdd = await request(app)
      .post(`/api/listings/${targetId}/favorite`)
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(favAdd.status).toBe(201);

    const favList = await request(app)
      .get('/api/me/favorites')
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(favList.status).toBe(200);
    expect(favList.body.data.some((l: { id: string }) => l.id === targetId)).toBe(true);

    // Send public inquiry without auth
    const inqRes = await request(app).post(`/api/listings/${targetId}/inquiries`).send({
      senderName: 'Guest Buyer',
      senderPhone: '+95 9 555 666 777',
      senderEmail: 'guest@example.mm',
      message: 'Hello, I would like to arrange a viewing of this Bahan condo tomorrow.',
    });
    expect(inqRes.status).toBe(201);

    // Owner (demo user) receives inquiry
    const ownerInq = await request(app)
      .get('/api/me/inquiries')
      .set('Authorization', `Bearer ${demoToken}`);
    expect(ownerInq.status).toBe(200);
    expect(
      ownerInq.body.data.some((i: { senderName: string }) => i.senderName === 'Guest Buyer'),
    ).toBe(true);

    // Remove favorite
    const favDel = await request(app)
      .delete(`/api/listings/${targetId}/favorite`)
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(favDel.status).toBe(200);
    expect(favDel.body.favorited).toBe(false);
  });

  it('Supports English and Burmese (my) locations, keyword search, bilingual listings & localized errors', async () => {
    // Locations return Burmese names & township labels
    const locRes = await request(app).get('/api/locations');
    expect(locRes.status).toBe(200);
    const yangon = locRes.body.locations.find((l: { slug: string }) => l.slug === 'yangon');
    expect(yangon.nameMy).toBe('ရန်ကုန်');
    expect(
      yangon.townshipsDetailed.some(
        (t: { value: string; labelMy: string }) => t.value === 'Bahan' && t.labelMy === 'ဗဟန်း',
      ),
    ).toBe(true);

    // Seeded listings include Burmese titles and support Burmese keyword search
    const burmeseSearch = await request(app).get('/api/listings?q=' + encodeURIComponent('ဗဟန်း'));
    expect(burmeseSearch.status).toBe(200);
    expect(burmeseSearch.body.meta.total).toBeGreaterThanOrEqual(1);
    expect(burmeseSearch.body.data[0].titleMy).toContain('ဗဟန်း');

    // Localized API error when Accept-Language: my
    const badLogin = await request(app)
      .post('/api/auth/login')
      .set('Accept-Language', 'my')
      .send({ email: 'demo@shwehome.mm', password: 'wrong-password' });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.message).toContain('မှားယွင်း');
  });
});
