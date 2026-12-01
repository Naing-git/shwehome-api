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
  nameMy: string;
  tagline: string;
  taglineMy: string;
  imageUrl: string;
  latitude: number;
  longitude: number;
  townships: readonly string[];
  townshipLabelsMy: Record<string, string>;
}

export const CITIES: Record<CitySlug, CityConfig> = {
  yangon: {
    slug: 'yangon',
    name: 'Yangon',
    nameMy: 'ရန်ကုန်',
    tagline: 'Commercial hub with luxury condos, heritage villas & riverside estates',
    taglineMy: 'ကွန်ဒိုများ၊ လုံးချင်းအိမ်များနှင့် စီးပွားရေးလုပ်ငန်းနေရာများ စုံလင်သော စီးပွားရေးမြို့တော်',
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
    townshipLabelsMy: {
      Bahan: 'ဗဟန်း',
      Yankin: 'ရန်ကင်း',
      Kamayut: 'ကမာရွတ်',
      Sanchaung: 'စမ်းချောင်း',
      Hlaing: 'လှိုင်',
      Mayangone: 'မရမ်းကုန်း',
      Dagon: 'ဒဂုံ',
      Lanmadaw: 'လမ်းမတော်',
      Pazundaung: 'ပုဇွန်တောင်',
      Thingangyun: 'သင်္ဃန်းကျွန်း',
      'South Okkalapa': 'တောင်ဥက္ကလာပ',
      'Thanlyin (Star City)': 'သန်လျင် (Star City)',
      'Hlaingthaya (Pun Hlaing)': 'လှိုင်သာယာ (ပန်းလှိုင်)',
    },
  },
  mandalay: {
    slug: 'mandalay',
    name: 'Mandalay',
    nameMy: 'မန္တလေး',
    tagline: 'Upper Myanmar cultural & trade center with spacious homes and commercial plots',
    taglineMy: 'ကျယ်ဝန်းသော လုံးချင်းအိမ်များနှင့် ကုန်သွယ်ရေးဆိုင်ခန်းများ ပေါများသော အထက်မြန်မာပြည်မြို့တော်',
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
    townshipLabelsMy: {
      Chanayethazan: 'ချမ်းအေးသာစံ',
      Chanmyathazi: 'ချမ်းမြသာစည်',
      'Maha Aungmyay': 'မဟာအောင်မြေ',
      Aungmyaythazan: 'အောင်မြေသာစံ',
      Pyigyidagun: 'ပြည်ကြီးတံခွန်',
      Amarapura: 'အမရပူရ',
      Patheingyi: 'ပုသိမ်ကြီး',
    },
  },
  bago: {
    slug: 'bago',
    name: 'Bago',
    nameMy: 'ပဲခူး',
    tagline: 'Fast-growing regional gateway offering serene garden homes & highway land',
    taglineMy: 'အေးချမ်းသော ခြံဝင်းအိမ်များနှင့် အဝေးပြေးလမ်းမဘေး မြေကွက်များ စုံလင်သော ဖွံ့ဖြိုးဆဲမြို့',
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
    townshipLabelsMy: {
      'Bago Township': 'ပဲခူးမြို့နယ်',
      Pyay: 'ပြည်',
      Taungoo: 'တောင်ငူ',
      Nyaunglebin: 'ညောင်လေးပင်',
      Waw: 'ဝေါ',
      Thanatpin: 'သနပ်ပင်',
      'Daik-U': 'ဒိုက်ဦး',
    },
  },
};

export function isValidTownship(city: CitySlug, township: string): boolean {
  return CITIES[city].townships.includes(township);
}

export function matchLocalizedLocationTerms(rawQuery: string): {
  cities: CitySlug[];
  townships: string[];
} {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { cities: [], townships: [] };

  const cities: CitySlug[] = [];
  const townships: string[] = [];

  for (const slug of CITY_SLUGS) {
    const cfg = CITIES[slug];
    if (cfg.name.toLowerCase().includes(q) || cfg.nameMy.includes(q)) {
      cities.push(slug);
    }
    for (const ts of cfg.townships) {
      const myLabel = cfg.townshipLabelsMy[ts] ?? '';
      if (ts.toLowerCase().includes(q) || myLabel.includes(q)) {
        townships.push(ts);
      }
    }
  }

  return { cities, townships };
}
