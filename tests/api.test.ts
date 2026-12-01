import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { applyMigrationsSql, createPrisma, type AppPrisma } from '../src/db/index.js';
import { seedDatabase } from '../src/db/seed.js';
import { DEMO_PASSWORD } from '../src/db/seedData.js';

describe('ShweHome Property Portal API (Prisma 7)', () => {
  let prisma: AppPrisma;
  let tempDir: string;
  let uploadsDir: string;
  let app: ReturnType<typeof createApp>;
  let demoToken = '';
  let secondUserToken = '';
  let createdListingId = '';
  let createdListingSlug = '';

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shwehome-prisma-test-'));
    uploadsDir = path.join(tempDir, 'uploads');
    fs.mkdirSync(uploadsDir, { recursive: true });
    const testDbUrl = `file:${path.join(tempDir, 'test.sqlite')}`;
    applyMigrationsSql(testDbUrl);
    prisma = createPrisma(testDbUrl);
    await seedDatabase(prisma, { reset: true });
    app = createApp({ prisma, uploadsDir });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    fs.rmSync(tempDir, { recursive: true, force: true });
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

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Nyi Nyi Again',
      email: 'NYINYI@example.mm',
      password: 'Password123!',
      phone: '+95 9 111 222 333',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONFLICT');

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

    const staticRes = await request(app).get(uploadedUrl);
    expect(staticRes.status).toBe(200);

    // Supports > 32-bit MMK prices (e.g. 30,000 Lakhs = 3,000,000,000 MMK) via Prisma BigInt!
    const createRes = await request(app)
      .post('/api/listings')
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({
        title: 'Freshly Renovated 3BR Home in Bago Township',
        titleMy: 'ပဲခူးမြို့နယ်ရှိ အသစ်ပြင်ဆင်ပြီး ၃ ခန်းပါ အိမ်',
        description:
          'Beautiful sunlit home with private garden, solar inverter power, and easy access to Bago town center.',
        listingType: 'sale',
        propertyType: 'house',
        priceMmk: 3_000_000_000,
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
    expect(createRes.body.listing.priceMmk).toBe(3_000_000_000);
    createdListingId = createRes.body.listing.id;
    createdListingSlug = createRes.body.listing.slug;

    const forbiddenPatch = await request(app)
      .patch(`/api/listings/${createdListingId}`)
      .set('Authorization', `Bearer ${demoToken}`)
      .send({ status: 'sold' });
    expect(forbiddenPatch.status).toBe(403);

    const forbiddenDelete = await request(app)
      .delete(`/api/listings/${createdListingId}`)
      .set('Authorization', `Bearer ${demoToken}`);
    expect(forbiddenDelete.status).toBe(403);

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

    const favAdd = await request(app)
      .post(`/api/listings/${targetId}/favorite`)
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(favAdd.status).toBe(201);

    const favList = await request(app)
      .get('/api/me/favorites')
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(favList.status).toBe(200);
    expect(favList.body.data.some((l: { id: string }) => l.id === targetId)).toBe(true);

    const inqRes = await request(app).post(`/api/listings/${targetId}/inquiries`).send({
      senderName: 'Guest Buyer',
      senderPhone: '+95 9 555 666 777',
      senderEmail: 'guest@example.mm',
      message: 'Hello, I would like to arrange a viewing of this Bahan condo tomorrow.',
    });
    expect(inqRes.status).toBe(201);

    const ownerInq = await request(app)
      .get('/api/me/inquiries')
      .set('Authorization', `Bearer ${demoToken}`);
    expect(ownerInq.status).toBe(200);
    expect(
      ownerInq.body.data.some((i: { senderName: string }) => i.senderName === 'Guest Buyer'),
    ).toBe(true);

    const favDel = await request(app)
      .delete(`/api/listings/${targetId}/favorite`)
      .set('Authorization', `Bearer ${secondUserToken}`);
    expect(favDel.status).toBe(200);
    expect(favDel.body.favorited).toBe(false);
  });

  it('Supports English and Burmese (my) locations, keyword search, bilingual listings & localized errors', async () => {
    const locRes = await request(app).get('/api/locations');
    expect(locRes.status).toBe(200);
    const yangon = locRes.body.locations.find((l: { slug: string }) => l.slug === 'yangon');
    expect(yangon.nameMy).toBe('ရန်ကုန်');
    expect(
      yangon.townshipsDetailed.some(
        (t: { value: string; labelMy: string }) => t.value === 'Bahan' && t.labelMy === 'ဗဟန်း',
      ),
    ).toBe(true);

    const burmeseSearch = await request(app).get('/api/listings?q=' + encodeURIComponent('ဗဟန်း'));
    expect(burmeseSearch.status).toBe(200);
    expect(burmeseSearch.body.meta.total).toBeGreaterThanOrEqual(1);
    expect(burmeseSearch.body.data[0].titleMy).toContain('ဗဟန်း');

    const badLogin = await request(app)
      .post('/api/auth/login')
      .set('Accept-Language', 'my')
      .send({ email: 'demo@shwehome.mm', password: 'wrong-password' });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.message).toContain('မှားယွင်း');
  });
});
