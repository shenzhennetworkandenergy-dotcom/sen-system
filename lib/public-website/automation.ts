export const automationSections = [
  {
    title: "Brand & colours",
    fields: [
      ["storeStatus", "Store status", "open", 8],
      ["logoAlt", "Logo description", "SEN Automation", 80],
      ["pageColor", "Page background", "#ffffff", 7],
      ["heroColor", "Banner background", "#f2f5f9", 7],
      ["barColor", "Top bar and footer", "#101f32", 7],
      ["accentColor", "Highlights and buttons", "#ff641b", 7],
      ["photoMode", "Banner image", "show", 8],
      ["pageTexture", "Page background image", "show", 8],
    ],
  },
  {
    title: "Banner",
    fields: [
      ["delivery", "Delivery notice", "সারা বাংলাদেশে ডেলিভারি", 72],
      ["eyebrow", "Banner label", "INDUSTRIAL AUTOMATION", 48],
      ["title", "Heading · line 1", "কারখানার জন্য", 40],
      ["secondLine", "Heading · line 2", "সঠিক", 24],
      ["titleAccent", "Highlighted words", "যন্ত্রাংশ", 30],
      [
        "description",
        "Banner introduction",
        "মডেল মিলিয়ে পণ্য কিনুন অথবা নিজের প্রতিষ্ঠানের নামে মুহূর্তেই কোটেশন তৈরি করুন।",
        240,
      ],
      ["browseLabel", "Browse button", "পণ্য দেখুন", 30],
      ["quoteLabel", "Quotation button", "কোটেশন তৈরি করুন", 36],
    ],
  },
  {
    title: "Navigation & footer",
    fields: [
      ["accountLabel", "Account button", "লগইন", 22],
      ["navQuote", "Quotation button", "কোটেশন", 22],
      ["cartLabel", "Cart button", "কার্ট", 22],
      ["ordersLabel", "Orders link", "আমার অর্ডার", 32],
      ["supportLabel", "Support link", "সহায়তা", 28],
      ["footer", "Footer text", "automation.sen.com.bd", 90],
      ["invoiceLabel", "Order history", "অর্ডার ও ইনভয়েস", 42],
      ["returnsLabel", "Return requests", "রিটার্ন", 32],
      ["savedLabel", "Saved quotations", "আমার কোটেশন", 42],
    ],
  },
  {
    title: "Catalogue",
    fields: [
      ["searchLabel", "Search prompt", "পণ্যের নাম, মডেল বা পার্ট নম্বর খুঁজুন", 90],
      ["brandVisibility", "Featured brand cards", "show", 8],
      ["brandsLabel", "Brand heading", "ব্র্যান্ড অনুযায়ী খুঁজুন", 60],
      ["productsLabel", "Catalogue heading", "অটোমেশন পণ্য", 60],
      ["allLabel", "All products", "সব পণ্য", 30],
      ["cartAction", "Add to cart", "কার্টে নিন", 28],
      ["quoteAction", "Add to quotation", "কোটেশনে যোগ", 28],
      ["unavailableLabel", "Out of stock", "স্টকে নেই", 28],
      ["helpVisibility", "Enquiry panel", "show", 8],
      ["helpTitle", "Help heading", "আপনার মডেলটি খুঁজে পাচ্ছেন না?", 100],
      [
        "helpText",
        "Help text",
        "পার্ট নম্বর বা চাহিদার তালিকা দিয়ে দর জানতে পারবেন।",
        250,
      ],
      ["helpLabel", "Help button", "দর জানতে চাই", 36],
    ],
  },
  {
    title: "About Us",
    fields: [
      ["aboutVisibility", "About page", "show", 8],
      ["aboutLabel", "Menu label", "আমাদের সম্পর্কে", 36],
      ["aboutTitle", "Page title", "SEN Automation সম্পর্কে", 110],
      [
        "aboutBody",
        "Company introduction",
        "SEN Automation-এ শিল্প অটোমেশনের পণ্য খুঁজতে পারেন মডেল বা পার্ট নম্বর দিয়ে। প্রয়োজন অনুযায়ী পণ্য বেছে নিজের প্রতিষ্ঠানের নামে কোটেশন তৈরি করুন।",
        6000,
      ],
    ],
  },
  {
    title: "Contact",
    fields: [
      ["contactVisibility", "Contact page", "show", 8],
      ["contactLabel", "Menu label", "যোগাযোগ", 36],
      ["contactTitle", "Page title", "আমাদের সঙ্গে যোগাযোগ করুন", 110],
      [
        "contactBody",
        "Introduction",
        "পণ্যের মডেল, পরিমাণ ও ডেলিভারির ঠিকানা লিখে SEN-কে বার্তা পাঠান।",
        2200,
      ],
      ["person", "Contact person", "", 100],
      ["phone", "Phone", "", 40],
      ["whatsapp", "WhatsApp with country code", "", 24],
      ["email", "Email", "", 254],
      ["address", "Office address", "", 500],
      ["hours", "Opening hours", "", 160],
      ["facebook", "Facebook page URL", "", 400],
      ["mapLink", "Google Maps URL", "", 500],
    ],
  },
  {
    title: "Search & sharing",
    fields: [
      [
        "seoTitle",
        "Browser and search title",
        "SEN Automation — automation.sen.com.bd",
        110,
      ],
      [
        "seoDescription",
        "Search description",
        "শিল্প অটোমেশনের পণ্যের মডেল, দাম ও স্টক দেখুন। SEN থেকে পণ্য কিনুন বা প্রতিষ্ঠানের কোটেশন তৈরি করুন।",
        300,
      ],
    ],
  },
] as const;
export const optionalContacts = new Set([
  "person",
  "phone",
  "whatsapp",
  "email",
  "address",
  "hours",
  "facebook",
  "mapLink",
]);
export function validAutomationField(name: string, value: string) {
  if (name.endsWith("Color")) return /^#[0-9a-f]{6}$/i.test(value);
  if (
    name.endsWith("Visibility") ||
    name === "photoMode" ||
    name === "pageTexture"
  )
    return ["show", "hide"].includes(value);
  if (name === "whatsapp") return /^\+?[1-9][0-9]{7,14}$/.test(value);
  if (name === "facebook" || name === "mapLink") {
    try {
      const url = new URL(value);
      const hosts =
        name === "facebook"
          ? ["facebook.com", "www.facebook.com", "m.facebook.com"]
          : [
              "maps.app.goo.gl",
              "maps.google.com",
              "www.google.com",
              "google.com",
            ];
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !url.port &&
        hosts.includes(url.hostname) &&
        (!["www.google.com", "google.com"].includes(url.hostname) ||
          /^\/maps(\/|$)/.test(url.pathname))
      );
    } catch {
      return false;
    }
  }
  return true;
}
export type StorePage = {
  slug: string;
  title: string;
  body: string;
  visible: boolean;
};
export function automationPages(value: unknown): StorePage[] | null {
  if (!Array.isArray(value) || value.length > 12) return null;
  const seen = new Set<string>(),
    result: StorePage[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") return null;
    const { slug, title, body, visible } = raw;
    if (
      typeof slug !== "string" ||
      !/^[a-z0-9][a-z0-9-]{0,59}$/.test(slug) ||
      seen.has(slug) ||
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 70 ||
      typeof body !== "string" ||
      !body.trim() ||
      body.length > 6000 ||
      typeof visible !== "boolean"
    )
      return null;
    seen.add(slug);
    result.push({ slug, title: title.trim(), body: body.trim(), visible });
  }
  return result;
}
export function publicAutomation<
  T extends {
    pages?: StorePage[];
    aboutVisibility: string;
    contactVisibility: string;
    photoMode: string;
    pageTexture: string;
  },
>(site: T) {
  const published: Record<string, unknown> = {
    ...site,
    pages: (site.pages ?? []).filter((page) => page.visible),
  };
  if (site.contactVisibility === "hide")
    for (const key of [
      "contactTitle",
      "contactBody",
      "contactLabel",
      ...optionalContacts,
    ])
      delete published[key];
  if (site.aboutVisibility === "hide")
    for (const key of ["aboutTitle", "aboutBody", "aboutLabel"])
      delete published[key];
  if (site.photoMode === "hide") delete published.background;
  if (site.pageTexture === "hide") delete published.wallpaper;
  return published;
}
