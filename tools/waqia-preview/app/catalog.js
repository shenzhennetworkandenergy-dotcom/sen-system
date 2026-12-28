import { categories, markets, makeStock, offered, listing, money, search } from "../../branch-pilot/catalog.mjs";
import { websiteCategoryCards, websiteOrbitCards } from "@/lib/public-website/category-display";
import { defaultWebsiteContent } from "@/lib/public-website/content";
import { website } from "@/lib/waqia/banners.mjs";
import { initial } from "@/lib/waqia/content.mjs";

const branch = markets.find(market => market.id === "sz");
const site = { ...branch, stock: makeStock(branch) };
export const waqia = website(initial, categories);
const businesses = categories.map((category, sortOrder) => ({
  ...category, active: true, sortOrder, themeColor: "#074786", icon: "🪷",
}));

export function homepage(lang, href, central, published) {
  const source = published ?? (central ? website(initial,central) : waqia);
  const cardsForSite = central ? central.map((c,i)=>({...c,active:true,sortOrder:i,themeColor:"#074786",icon:"🪷"})) : businesses;
  const english = defaultWebsiteContent("home");
  const content = { ...english, ...(lang === "zh" ? {
    title: "全球贸易与", titleAccent: "工业解决方案",
    description: "立足深圳，面向全球，为多个行业提供采购、销售、服务与技术支持。",
    productsLabel: "探索我们的业务", serviceOne: "全球采购", serviceTwo: "销售与分销",
    serviceThree: "服务与支持", serviceFour: "端到端解决方案",
    benefitOne: "跨国运营", benefitTwo: "多元行业", benefitThree: "销售 · 服务 · 支持", benefitFour: "全球合作伙伴",
  } : {}), productsHref: href("/businesses") };
  const cards = websiteCategoryCards(cardsForSite, english, "en", value => value);
  const orbit = websiteOrbitCards(cards).map(card => {
    const slide = source.slides.find(s => s.id === card.id);
    const name = lang === "zh" && card.name === "Fragrances & Perfumery" ? "香水与香氛" : slide?.title[lang] || card.name;
    return { ...card, name, href: href("/products", { category: card.id }), banner: slide?.image || slide?.fallback || "/waqia/assets/shenzhen.webp" };
  });
  return { content, orbit };
}

export function catalogue(lang, term, category) {
  const selection = new Set(search(term || "", category).map(product => product.id));
  return offered(site).filter(p => selection.has(p.id)).map(p => {
    const { price, available } = listing(site, p.id);
    return { sku: p.sku, name: p.title[lang], id: p.id, image: p.image, description: p.body[lang],
      available, price, displayPrice: price == null ? (lang === "en" ? "On request" : "询价") : money(price, "CNY") };
  });
}
