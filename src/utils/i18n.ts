import type { Request } from 'express';

export type SupportedLang = 'en' | 'my';

export function getRequestLang(req: Request): SupportedLang {
  const queryLang = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : '';
  if (queryLang === 'my' || queryLang === 'mm') return 'my';
  if (queryLang === 'en') return 'en';

  const header = req.headers['accept-language'];
  if (typeof header === 'string') {
    const primary = header.split(',')[0]?.trim().toLowerCase() ?? '';
    if (primary.startsWith('my') || primary.startsWith('mm')) {
      return 'my';
    }
  }
  return 'en';
}

const MESSAGES = {
  en: {
    authRequired: 'Authentication required',
    accountDeleted: 'Account no longer exists',
    invalidToken: 'Invalid or expired authentication token',
    emailExists: 'An account with this email already exists',
    emailExistsField: 'This email is already registered',
    invalidCredentials: 'Invalid email or password',
    listingNotFound: 'Listing not found',
    editForbidden: 'You can only edit your own listings',
    deleteForbidden: 'You can only delete your own listings',
    invalidTownship: 'Invalid township for selected city',
    attachImage: 'Please attach at least one image file',
    invalidImageType: 'Only JPEG, PNG, and WebP images are allowed',
    fileTooLarge: 'Each photo must be 5 MB or smaller',
    routeNotFound: 'API route not found',
    invalidRequest: 'Invalid request data',
    unexpectedError: 'An unexpected error occurred',
  },
  my: {
    authRequired: 'ဆက်လက်လုပ်ဆောင်ရန် အကောင့်ဝင်ရန် လိုအပ်ပါသည်',
    accountDeleted: 'ဤအကောင့် မရှိတော့ပါ',
    invalidToken: 'အကောင့်အထောက်အထား သက်တမ်းကုန်ဆုံးနေပါသည်',
    emailExists: 'ဤအီးမေးလ်ဖြင့် အကောင့်ဖွင့်ထားပြီးသား ဖြစ်ပါသည်',
    emailExistsField: 'ဤအီးမေးလ်ကို အသုံးပြုထားပြီး ဖြစ်ပါသည်',
    invalidCredentials: 'အီးမေးလ် သို့မဟုတ် စကားဝှက် မှားယွင်းနေပါသည်',
    listingNotFound: 'အိမ်ခြံမြေကြော်ငြာ မတွေ့ပါ',
    editForbidden: 'မိမိတင်ထားသော ကြော်ငြာများကိုသာ ပြင်ဆင်နိုင်ပါသည်',
    deleteForbidden: 'မိမိတင်ထားသော ကြော်ငြာများကိုသာ ဖျက်နိုင်ပါသည်',
    invalidTownship: 'ရွေးချယ်ထားသော မြို့နှင့် မြို့နယ် မကိုက်ညီပါ',
    attachImage: 'အနည်းဆုံး ပုံတစ်ပုံ ရွေးချယ်တင်ပေးပါ',
    invalidImageType: 'JPEG, PNG နှင့် WebP ပုံများကိုသာ တင်နိုင်ပါသည်',
    fileTooLarge: 'ပုံတစ်ပုံလျှင် 5 MB ထက် မကျော်ရပါ',
    routeNotFound: 'API လမ်းကြောင်း မတွေ့ပါ',
    invalidRequest: 'ဖြည့်သွင်းထားသော အချက်အလက်များ မမှန်ကန်ပါ',
    unexpectedError: 'မမျှော်လင့်ထားသော အမှားတစ်ခု ဖြစ်ပွားခဲ့ပါသည်',
  },
} as const;

export type ApiMessageKey = keyof typeof MESSAGES.en;

export function tApi(lang: SupportedLang, key: ApiMessageKey): string {
  return MESSAGES[lang][key];
}
