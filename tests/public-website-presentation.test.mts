import assert from "node:assert/strict";
import test from "node:test";
import type { BusinessCategory } from "../types/category.ts";
import { readWebsiteContent, safeWebsiteHref } from "../lib/public-website/content.ts";
import { websiteCategoryCards } from "../lib/public-website/category-display.ts";
import { localizeWebsiteContent, referencedWebsiteImages } from "../lib/public-website/presentation.ts";
import { orbitPosition } from "../components/home/business-orbit-position.ts";

test("custom tabs only accept local public destinations", () => {
  for (const href of ["/#categories", "/about", "/products?category=energy", "/global-network"]) {
    assert.equal(safeWebsiteHref(href), true, href);
  }
  for (const href of ["//example.test", "/%2Fexample.test", "/%5Cexample.test", "/%61dmin", "/about/../api/ping", "/employee", "/logout", "javascript:alert(1)"]) {
    assert.equal(safeWebsiteHref(href), false, href);
  }
  const header = readWebsiteContent("header", { menu: [
    { en: "Hidden", bn: "লুকানো", href: "/about", hidden: true },
    { en: "Unsafe", href: "https://example.test" },
    { en: "Visible", href: "/global-network" },
  ] });
  assert.deepEqual(header.menu?.map(({ en, hidden }) => [en, hidden]), [["Hidden", true], ["Visible", false]]);
});

test("localization falls back to default Bengali content and preserves the destination", () => {
  const home = readWebsiteContent("home", { title: "Custom title", productsHref: "/products", translations: {
    title: "বাংলা শিরোনাম", description: " ", productsHref: "/admin",
  } });
  assert.equal(localizeWebsiteContent(home, "en").title, "Custom title");
  const bn = localizeWebsiteContent(home, "bn");
  assert.equal(bn.title, "বাংলা শিরোনাম");
  assert.ok(bn.description.length);
  assert.equal(bn.productsHref, "/products");
});

test("orbit display uses active ERP categories and keeps overrides cosmetic", () => {
  const image = "a1234567-ab12-abcd-ab12-abcde1234567.webp";
  const base: BusinessCategory = {
    id: "test-one", name: "Networking", slug: "networking", description: null, tagline: null, themeColor: "#0066ff",
    foregroundColor: "#ffffff", icon: null, imagePath: null, imageUrl: null, active: true, sortOrder: 10, productCount: 4, fields: [],
  };
  const home = readWebsiteContent("home", { categories: { "test-one": { en: "Data Networks", bn: "ডেটা নেটওয়ার্ক", image } } });
  const cards = websiteCategoryCards([base, { ...base, id: "hidden", active: false }], home, "bn", (file) => "/asset/" + file);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].name, "ডেটা নেটওয়ার্ক");
  assert.equal(cards[0].href, "/products?category=networking");
  assert.equal(cards[0].imageUrl, "/asset/" + image);
  assert.ok(referencedWebsiteImages(home).includes(image));
  assert.equal(base.name, "Networking");
});

test("a category passes behind the centered globe and returns in front on the same orbit", () => {
  const front = orbitPosition(0, 8, 0);
  const rear = orbitPosition(0, 8, 0.5);
  assert.ok(front.top > 50 && front.z > 10);
  assert.ok(rear.top < 50 && rear.z < 8);
  assert.ok(rear.scale < front.scale);
  assert.ok(Math.abs(rear.left + front.left - 100) < 1e-6);
  assert.ok(Math.abs(orbitPosition(0, 8, 1).top - front.top) < 1e-6);
});
