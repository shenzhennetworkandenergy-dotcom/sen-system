import { readWebsitePresentation, safeWebsiteHref, type WebsitePresentation } from "./presentation.ts";
export { isWebsiteImage, safeWebsiteHref } from "./presentation.ts";

export const websitePages = ["home", "header", "about", "network", "contact", "automation"] as const;
export type WebsitePage = typeof websitePages[number];

export const websitePaths = { home: "/", header: "/", about: "/about", network: "/global-network", contact: "/contact", automation: "https://automation.sen.com.bd" } as const;
export const websiteLabels = { home: "Home", header: "Header & menu", about: "About us", network: "Global network", contact: "Contact us", automation: "automation.sen.com.bd" } as const;

export function isWebsitePage(value: unknown): value is WebsitePage {
  return websitePages.some((page) => page === value);
}

type Field = readonly [name: string, label: string, defaultValue: string, maxLength?: number];
type Section = { title: string; fields: readonly Field[] };

export const websiteSections = {
  automation: [
    { title: "SEN Automation · Storefront", fields: [
      ["storeStatus", "Store status", "open", 8],
      ["delivery", "Delivery notice", "সারা বাংলাদেশে ডেলিভারি", 72],
      ["eyebrow", "Banner label", "INDUSTRIAL AUTOMATION", 48],
      ["title", "Heading · line 1", "কারখানার জন্য", 40],
      ["secondLine", "Heading · line 2", "সঠিক", 24],
      ["titleAccent", "Highlighted words", "যন্ত্রাংশ", 30],
      ["description", "Banner introduction", "মডেল মিলিয়ে পণ্য কিনুন অথবা নিজের প্রতিষ্ঠানের নামে মুহূর্তেই কোটেশন তৈরি করুন।", 240],
      ["browseLabel", "Browse button", "পণ্য দেখুন", 30],
      ["quoteLabel", "Quotation button", "কোটেশন তৈরি করুন", 36],
    ] },
    { title: "Catalogue and assistance", fields: [
      ["searchLabel", "Search prompt", "পণ্যের নাম, মডেল বা পার্ট নম্বর খুঁজুন", 90],
      ["brandsLabel", "Brand heading", "ব্র্যান্ড অনুযায়ী খুঁজুন", 60],
      ["productsLabel", "Catalogue heading", "অটোমেশন পণ্য", 60],
      ["helpTitle", "Help heading", "আপনার মডেলটি খুঁজে পাচ্ছেন না?", 100],
      ["helpText", "Help text", "পার্ট নম্বর বা চাহিদার তালিকা দিয়ে দর জানতে পারবেন।", 250],
      ["helpLabel", "Help button", "দর জানতে চাই", 36],
      ["footer", "Footer", "automation.sen.com.bd", 90],
    ] },
  ],
  home: [
    { title: "Homepage banner", fields: [
      ["title", "Main headline", "Global Trade &"],
      ["titleAccent", "Second line of headline", "Industrial Solutions"],
      ["description", "Introductory text", "Multinational supply, sales, service and support across key industries for a connected world.", 1200],
      ["productsLabel", "Explore button label", "Explore Our Businesses", 60],
      ["productsHref", "Explore button destination", "/#categories", 300],
    ] },
    { title: "Services and highlights", fields: [
      ["serviceOne", "First service", "Global Sourcing", 70],
      ["serviceTwo", "Second service", "Sales & Distribution", 70],
      ["serviceThree", "Third service", "Service & Support", 70],
      ["serviceFour", "Fourth service", "End-to-End Solutions", 70],
      ["benefitOne", "First highlight", "Multi-Country Operations", 70],
      ["benefitTwo", "Second highlight", "Diverse Industries", 70],
      ["benefitThree", "Third highlight", "Sales · Service · Support", 70],
      ["benefitFour", "Fourth highlight", "One Global Partner", 70],
    ] },
  ],
  header: [
    { title: "Public branding", fields: [
      ["tagline", "Company tagline", "A Multinational Technology & Trade Group", 100],
      ["logoAlt", "Logo description (alt text)", "SEN — Shenzhen Energy & Networks"],
      ["products", "Products label", "Products", 40],
      ["download", "Download button label", "Download SEN App", 60],
    ] },
  ],
  about: [
    { title: "About SEN", fields: [
      ["title", "Main headline", "China-based sourcing. Bangladesh operations. Global project support."],
      ["description", "Company overview", "SEN connects China-based technology sourcing with Bangladesh operations and global customer requirements across enterprise networking, energy, medical and industrial equipment.", 1800],
    ] },
    { title: "About cards", fields: [
      ["cardOneTitle", "First card heading", "Technical matching"],
      ["cardOneText", "First card text", "We match models, specifications and compatible components before quotation.", 700],
      ["cardTwoTitle", "Second card heading", "Verified procurement"],
      ["cardTwoText", "Second card text", "Products, suppliers and images are reviewed before catalogue publication and delivery.", 700],
      ["cardThreeTitle", "Third card heading", "Coordinated delivery"],
      ["cardThreeText", "Third card text", "Our team supports quotation, sourcing, documentation and project delivery from one workflow.", 700],
    ] },
  ],
  network: [
    { title: "Global Network", fields: [
      ["title", "Main headline", "China → Bangladesh → Worldwide"],
      ["description", "Network introduction", "One connected sourcing and delivery network, from suppliers in China to businesses in Bangladesh and worldwide.", 1200],
      ["chinaTitle", "China heading", "China sourcing network"],
      ["chinaText", "China details", "Supplier discovery, technical matching, verification and shipment coordination.", 700],
      ["bdTitle", "Bangladesh heading", "Bangladesh operations"],
      ["bdText", "Bangladesh details", "Local quotation support, warehouse coordination and customer delivery.", 700],
      ["worldTitle", "International heading", "Worldwide projects"],
      ["worldText", "International details", "Coordinated sourcing and delivery for international project requirements.", 700],
    ] },
  ],
  contact: [
    { title: "Contact SEN", fields: [
      ["title", "Main headline", "Talk to our sourcing and project team."],
      ["description", "Introductory text", "Share a product model, technical specification, quantity, tender, or project requirement and our team will respond with the next practical step.", 1200],
    ] },
    { title: "Office details", fields: [
      ["office", "Office name", "Bangladesh office"],
      ["address", "Mailing address", "House 67, Level 3, Laboratory Road, New Elephant Road\nBehind Multiplan Center, Dhaka 1205, Bangladesh", 700],
      ["phone", "Call / WhatsApp number", "+880 1805-226599", 40],
      ["email", "Contact email", "szwaqia@vip.163.com", 254],
    ] },
    { title: "Quotation section", fields: [
      ["quoteTitle", "Heading", "Need a formal quotation?"],
      ["quoteDescription", "Text", "Search and select the exact catalogue product, then include your quantity, configuration and delivery requirements.", 1200],
      ["quoteLabel", "Quotation button label", "Request a quotation", 60],
    ] },
  ],
} as const satisfies Record<WebsitePage, readonly Section[]>;

export type WebsiteContent<P extends WebsitePage> = Record<
  (typeof websiteSections)[P][number]["fields"][number][0],
  string
> & WebsitePresentation;

export function getWebsiteSections(page: WebsitePage): readonly Section[] {
  return websiteSections[page];
}

export function defaultWebsiteContent<P extends WebsitePage>(page: P): WebsiteContent<P> {
  return { ...Object.fromEntries(getWebsiteSections(page).flatMap(({ fields }) =>
    fields.map(([name, , value]) => [name, value]),
  )), ...readWebsitePresentation(page, {}) } as WebsiteContent<P>;
}

export function websitePhoneHref(text: string) {
  return `tel:${text.replace(/[^+\d]/g, "")}`;
}

function validField(name: string, value: unknown, maxLength = 180): value is string {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) return false;
  if (name === "storeStatus") return value === "open" || value === "paused";
  if (name === "email") return /^[a-z\d._%+-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(value);
  if (name === "phone") return /^\+?[\d ()-]+$/.test(value) && /^tel:\+?\d{7,15}$/.test(websitePhoneHref(value));
  if (name === "productsHref") return safeWebsiteHref(value);
  return true;
}

export function readWebsiteContent<P extends WebsitePage>(page: P, input: unknown): WebsiteContent<P> {
  const content = defaultWebsiteContent(page);
  if (typeof input !== "object" || input === null) return content;

  const values = input as Record<string, unknown>;
  for (const { fields } of getWebsiteSections(page)) {
    for (const [name, , , limit] of fields) {
      const value = values[name];
      if (validField(name, value, limit)) (content as Record<string, string>)[name] = value;
    }
  }
  return { ...content, ...readWebsitePresentation(page, values) };
}


export function parseWebsiteForm(page: WebsitePage, form: FormData) {
  const content: Record<string, string> = {};
  for (const { fields } of getWebsiteSections(page)) {
    for (const [name, label, , limit = 180] of fields) {
      const raw = form.get(name);
      const value = typeof raw === "string" ? raw.trim() : raw;
      if (!validField(name, value, limit)) {
        return { error: `Enter a valid ${label.toLowerCase()} (up to ${limit} characters).` } as const;
      }
      content[name] = value;
    }
  }
  return { content } as const;
}
