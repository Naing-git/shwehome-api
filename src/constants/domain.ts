export const CITY_SLUGS = ['yangon', 'mandalay', 'bago'] as const;
export type CitySlug = (typeof CITY_SLUGS)[number];

export const LISTING_TYPES = ['sale', 'rent'] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

export const PROPERTY_TYPES = ['condo', 'apartment', 'house', 'land', 'commercial'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const LISTING_STATUSES = ['active', 'sold', 'rented', 'archived'] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const FURNISHING_OPTIONS = [
  'unfurnished',
  'partially_furnished',
  'fully_furnished',
] as const;
export type FurnishingOption = (typeof FURNISHING_OPTIONS)[number];

export const RENT_PERIODS = ['month', 'year'] as const;
export type RentPeriod = (typeof RENT_PERIODS)[number];

export const AMENITIES = [
  'lift',
  'backup_generator',
  'security_24_7',
  'car_parking',
  'air_conditioning',
  'swimming_pool',
  'gym',
  'solar_inverter',
  'water_heater',
  'garden',
  'balcony',
  'fiber_internet',
] as const;
export type AmenitySlug = (typeof AMENITIES)[number];

export interface CityConfig {
  slug: CitySlug;
  name: string;
  tagline: string;
  imageUrl: string;
  latitude: number;
  longitude: number;
  townships: readonly string[];
}

export const CITIES: Record<CitySlug, CityConfig> = {
  yangon: {
    slug: 'yangon',
    name: 'Yangon',
    tagline: 'Commercial hub with luxury condos, heritage villas & riverside estates',
    imageUrl:
      'https://images.unsplash.com/photo-1578157695179-d7b7ddeb2f53?auto=format&fit=crop&w=1200&q=80',
    latitude: 16.8409,
    longitude: 96.1735,
    townships: [
      'Bahan',
      'Yankin',
      'Kamayut',
      'Sanchaung',
      'Hlaing',
      'Mayangone',
      'Dagon',
      'Lanmadaw',
      'Pazundaung',
      'Thingangyun',
      'South Okkalapa',
      'Thanlyin (Star City)',
      'Hlaingthaya (Pun Hlaing)',
    ],
  },
  mandalay: {
    slug: 'mandalay',
    name: 'Mandalay',
    tagline: 'Upper Myanmar cultural & trade center with spacious homes and commercial plots',
    imageUrl:
      'https://images.unsplash.com/photo-1540611025311-01df3cef54b5?auto=format&fit=crop&w=1200&q=80',
    latitude: 21.9588,
    longitude: 96.0891,
    townships: [
      'Chanayethazan',
      'Chanmyathazi',
      'Maha Aungmyay',
      'Aungmyaythazan',
      'Pyigyidagun',
      'Amarapura',
      'Patheingyi',
    ],
  },
  bago: {
    slug: 'bago',
    name: 'Bago',
    tagline: 'Fast-growing regional gateway offering serene garden homes & highway land',
    imageUrl:
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80',
    latitude: 17.3352,
    longitude: 96.4814,
    townships: [
      'Bago Township',
      'Pyay',
      'Taungoo',
      'Nyaunglebin',
      'Waw',
      'Thanatpin',
      'Daik-U',
    ],
  },
};

export function isValidTownship(city: CitySlug, township: string): boolean {
  return CITIES[city].townships.includes(township);
}
