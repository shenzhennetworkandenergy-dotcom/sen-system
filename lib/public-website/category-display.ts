import type { BusinessCategory } from "../../types/category.ts";
import type { OrbitCategory } from "../../components/home/BusinessOrbit.tsx";
import type { WebsiteContent } from "./content.ts";
import type { WebsiteLanguage } from "./presentation.ts";
import { publicBusinessCategoryCards } from "../catalog/business-category-view.ts";

const starterImages = {
  networking: "networking", "medical-equipment": "medical-equipment", medical: "medical-equipment",
  energy: "energy", "commercial-equipment": "commercial-equipment", garments: "garments",
  "industrial-automation": "industrial-automation", "industrial-components": "industrial-components",
  semiconductors: "semiconductors",
} as const;

const bengaliCategoryNames: Record<string, string> = {
  networking: "আইটি ও নেটওয়ার্কিং", medical: "চিকিৎসা সরঞ্জাম", "medical-equipment": "চিকিৎসা সরঞ্জাম",
  energy: "বিদ্যুৎ ও জ্বালানি", "commercial-equipment": "বাণিজ্যিক সরঞ্জাম", garments: "ফ্যাশন ও পোশাক",
  "industrial-automation": "শিল্প অটোমেশন", "industrial-components": "শিল্প যন্ত্রাংশ", semiconductors: "সেমিকন্ডাক্টর ও ইলেকট্রনিকস",
};

export function websiteCategoryCards(categories: BusinessCategory[], content: WebsiteContent<"home">, language: WebsiteLanguage, imageUrl: (image: string) => string) {
  return publicBusinessCategoryCards(categories).map((category) => {
    const custom = content.categories?.[category.id];
    const starter = starterImages[category.slug as keyof typeof starterImages];
    const name = language === "bn" ? custom?.bn || custom?.en || bengaliCategoryNames[category.slug] || category.name : custom?.en || category.name;
    return {
      ...category, name,
      imageUrl: custom?.image ? imageUrl(custom.image) : category.imageUrl || (starter ? `/website/categories/${starter}.webp` : null),
    };
  });
}

export function websiteOrbitCards(cards: ReturnType<typeof websiteCategoryCards>): OrbitCategory[] {
  return cards.map((card) => ({ id: card.id, name: card.name, href: card.href, image: card.imageUrl ?? undefined, icon: card.icon, color: card.themeColor }));
}
