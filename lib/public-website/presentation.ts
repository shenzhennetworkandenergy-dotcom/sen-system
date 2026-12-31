import { automationPages, type StorePage } from "./automation.ts";
export type WebsiteLanguage = "en" | "bn";
export type MenuItem = { en: string; bn: string; href: string; hidden: boolean };
export type CategoryDisplay = { en?: string; bn?: string; image?: string };
export type WebsitePresentation = {
  wallpaper?: string;
  pages?: StorePage[];
  logo?: string;
  background?: string;
  globe?: string;
  translations: Record<string, string>;
  menu?: MenuItem[];
  categories?: Record<string, CategoryDisplay>;
};

export const websiteAssets = {
  automation: [
    { key: "background", label: "Automation banner", fallback: "/website/automation.webp", ratio: "wide" },
    { key: "wallpaper", label: "Page background", fallback: "", ratio: "source" },
    { key: "logo", label: "Automation logo", fallback: "/website/automation.svg", ratio: "logo" },
  ],
  home: [
    { key: "background", label: "Homepage background", fallback: "/website/skyline.webp", ratio: "wide" },
    { key: "globe", label: "Earth texture", fallback: "/website/earth.webp", ratio: "globe" },
  ],
  header: [{ key: "logo", label: "Header logo", fallback: "/brand/sen-official-logo.png", ratio: "logo" }],
} as const;

export const defaultMenu: MenuItem[] = [
  { en: "Home", bn: "হোম", href: "/", hidden: false },
  { en: "About Us", bn: "আমাদের সম্পর্কে", href: "/about", hidden: false },
  { en: "Businesses", bn: "ব্যবসাসমূহ", href: "/#categories", hidden: false },
  { en: "Solutions", bn: "সমাধান", href: "/solutions", hidden: false },
  { en: "Global Network", bn: "বিশ্বব্যাপী নেটওয়ার্ক", href: "/global-network", hidden: false },
  { en: "Contact", bn: "যোগাযোগ", href: "/contact", hidden: false },
];

export const bengaliDefaults: Record<string, Record<string, string>> = {
  home: {
    title: "বিশ্ব বাণিজ্য ও", titleAccent: "শিল্প সমাধান",
    description: "বিশ্বজুড়ে বিভিন্ন শিল্পে পণ্য সরবরাহ, বিক্রয়, সেবা ও সহায়তা।",
    productsLabel: "আমাদের ব্যবসাসমূহ দেখুন",
    serviceOne: "বিশ্বব্যাপী পণ্য সংগ্রহ", serviceTwo: "বিক্রয় ও বিতরণ",
    serviceThree: "সেবা ও সহায়তা", serviceFour: "সম্পূর্ণ সমাধান",
    benefitOne: "বহু দেশে কার্যক্রম", benefitTwo: "বিভিন্ন শিল্পখাত",
    benefitThree: "বিক্রয় · সেবা · সহায়তা", benefitFour: "একজন বৈশ্বিক অংশীদার",
  },
  header: { tagline: "বহুজাতিক প্রযুক্তি ও বাণিজ্য গ্রুপ", logoAlt: "SEN — শেনঝেন এনার্জি অ্যান্ড নেটওয়ার্কস", products: "পণ্য", download: "SEN অ্যাপ ডাউনলোড" },
  about: {
    title: "চীন থেকে পণ্য সংগ্রহ। বাংলাদেশে কার্যক্রম। বিশ্বজুড়ে প্রকল্প সহায়তা।",
    description: "SEN নেটওয়ার্কিং, বিদ্যুৎ, চিকিৎসা ও শিল্প সরঞ্জামের জন্য চীনভিত্তিক সংগ্রহের সঙ্গে বাংলাদেশ ও আন্তর্জাতিক গ্রাহকদের সংযুক্ত করে।",
    cardOneTitle: "প্রযুক্তিগত যাচাই", cardOneText: "কোটেশনের আগে মডেল, স্পেসিফিকেশন ও উপযোগী যন্ত্রাংশ মিলিয়ে দেখি।",
    cardTwoTitle: "যাচাই করা সংগ্রহ", cardTwoText: "ক্যাটালগ প্রকাশ ও ডেলিভারির আগে পণ্য, সরবরাহকারী ও ছবি যাচাই করা হয়।",
    cardThreeTitle: "সমন্বিত ডেলিভারি", cardThreeText: "একই দল কোটেশন, সংগ্রহ, নথি ও প্রকল্প ডেলিভারিতে সহায়তা করে।",
  },
  network: {
    title: "চীন → বাংলাদেশ → বিশ্বব্যাপী", description: "চীনে সরবরাহকারী থেকে বাংলাদেশ ও বিশ্বের ব্যবসাগুলো পর্যন্ত সমন্বিত সংগ্রহ ও ডেলিভারি।",
    chinaTitle: "চীনে পণ্য সংগ্রহ", chinaText: "সরবরাহকারী খোঁজা, প্রযুক্তিগত যাচাই ও শিপমেন্ট সমন্বয়।",
    bdTitle: "বাংলাদেশে কার্যক্রম", bdText: "স্থানীয় কোটেশন, গুদাম সমন্বয় ও গ্রাহকের কাছে ডেলিভারি।",
    worldTitle: "আন্তর্জাতিক প্রকল্প", worldText: "আন্তর্জাতিক প্রকল্পের জন্য পণ্য সংগ্রহ ও ডেলিভারি।",
  },
  contact: {
    title: "আমাদের পণ্য সংগ্রহ ও প্রকল্প দলের সঙ্গে কথা বলুন।",
    description: "মডেল, স্পেসিফিকেশন, পরিমাণ বা প্রকল্পের চাহিদা জানান। আমাদের দল পরবর্তী ধাপ জানাবে।",
    office: "বাংলাদেশ অফিস",
    address: "বাড়ি ৬৭, লেভেল ৩, ল্যাবরেটরি রোড, নিউ এলিফ্যান্ট রোড\nমাল্টিপ্ল্যান সেন্টারের পেছনে, ঢাকা ১২০৫, বাংলাদেশ",
    quoteTitle: "আনুষ্ঠানিক কোটেশন দরকার?", quoteDescription: "ক্যাটালগ থেকে পণ্য বেছে পরিমাণ, কনফিগারেশন ও ডেলিভারির চাহিদা জানান।",
    quoteLabel: "কোটেশন চেয়ে পাঠান",
  },
};

export function websiteLanguage(value: unknown): WebsiteLanguage {
  return value === "bn" ? "bn" : "en";
}

export function safeWebsiteHref(value: string) {
  if (!/^\/(?!\/)/.test(value) || /[\\\s\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const parsed = new URL(value, "https://sen.com.bd");
    const path = decodeURIComponent(parsed.pathname);
    return parsed.origin === "https://sen.com.bd" && /^\/(?!\/)/.test(path) &&
      !/[\\\u0000-\u001f\u007f]/.test(path) && !/^\/(?:admin|employee|api|logout)(?:\/|$)/i.test(path);
  } catch { return false; }
}

export function isWebsiteImage(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\.(?:jpg|webp)$/.test(value);
}

function cleanText(value: unknown, limit: number) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

export function parseMenuItem(input: unknown): MenuItem | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  const en = cleanText(value.en, 60);
  const bn = cleanText(value.bn, 60);
  const href = cleanText(value.href, 300);
  return en && safeWebsiteHref(href) ? { en, bn, href, hidden: value.hidden === true } : null;
}

export function readWebsitePresentation(page: string, values: Record<string, unknown>): WebsitePresentation {
  const translations: Record<string, string> = {};
  const input = values.translations as Record<string, unknown> | undefined;
  for (const [name, fallback] of Object.entries(bengaliDefaults[page] ?? {})) {
    translations[name] = cleanText(input?.[name], 1800) || fallback;
  }
  if (page === "automation") return {
    translations, pages: automationPages(values.pages) ?? [],
    ...(isWebsiteImage(values.wallpaper) ? { wallpaper: values.wallpaper } : {}),
    ...(isWebsiteImage(values.logo) ? { logo: values.logo } : {}),
    ...(isWebsiteImage(values.background) ? { background: values.background } : {}),
  };
  if (page === "header") {
    const menu = Array.isArray(values.menu)
      ? values.menu.slice(0, 30).map(parseMenuItem).filter((item): item is MenuItem => Boolean(item))
      : defaultMenu;
    return { translations, menu, ...(isWebsiteImage(values.logo) ? { logo: values.logo } : {}) };
  }
  if (page !== "home") return { translations };

  const categories: Record<string, CategoryDisplay> = {};
  const raw = values.categories;
  if (raw && typeof raw === "object") {
    for (const id of Object.keys(raw).sort()) {
      if (!/^[a-z\d-]{1,100}$/i.test(id)) continue;
      const item = (raw as Record<string, CategoryDisplay | undefined>)[id];
      const en = cleanText(item?.en, 100);
      const bn = cleanText(item?.bn, 100);
      const image = isWebsiteImage(item?.image) ? item.image : undefined;
      if (en || bn || image) categories[id] = { ...(en ? { en } : {}), ...(bn ? { bn } : {}), ...(image ? { image } : {}) };
    }
  }
  return {
    translations, categories,
    ...(isWebsiteImage(values.background) ? { background: values.background } : isWebsiteImage(values.image) ? { background: values.image } : {}),
    ...(isWebsiteImage(values.globe) ? { globe: values.globe } : {}),
  };
}

export function localizeWebsiteContent<T extends WebsitePresentation>(content: T, language: WebsiteLanguage): T {
  return language === "bn" ? { ...content, ...content.translations } : content;
}

export function referencedWebsiteImages(content: WebsitePresentation) {
  return [content.wallpaper, content.background, content.globe, content.logo, ...Object.values(content.categories ?? {}).map((category) => category.image)];
}
