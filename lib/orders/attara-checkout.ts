import { createHmac } from "node:crypto";
import { epsProductTotal, readEpsProductSelection } from "./eps-product-checkout.ts";
import { openPowerSemiIntent, sealPowerSemiIntent } from "./powersemi-checkout.ts";

export const attaraIntentTtl = 15 * 60;
export const attaraPostPath = "/api/checkout/al-attara";
export const attaraResumePath = (id: string) => "/checkout/al-attara?" + new URLSearchParams({ request: id });

export function readAttaraSelection(form: URLSearchParams) {
  if (["slug", "quantity", "expected_total"].some(k => form.getAll(k).length !== 1) ||
      form.getAll("variation_id").length > 1) return null;
  const slug = form.get("slug");
  const selection = readEpsProductSelection(form.get("quantity"), form.get("variation_id"));
  const displayed = form.get("expected_total");
  if (!slug || !/^[a-z0-9][a-z0-9_-]{0,239}$/.test(slug) || !selection ||
      !displayed || !/^\d{1,12}(?:\.\d{1,4})?$/.test(displayed)) return null;
  const total = epsProductTotal(Number(displayed), 1);
  if (!total) return null;
  return { slug, total, quantity: selection.quantity, ...(selection.variationId ? { variationId: selection.variationId } : {}) };
}

type Selection = NonNullable<ReturnType<typeof readAttaraSelection>>;
export type AttaraIntent = Selection & { id: string; expires: number };

function attaraKey(secret: string) {
  return createHmac("sha256", secret).update("sen-al-attara-checkout:v1").digest("hex");
}

export function sealAttaraIntent(intent: AttaraIntent, secret: string) {
  return sealPowerSemiIntent(intent, attaraKey(secret));
}

export function openAttaraIntent(token: string | undefined, id: unknown, secret: string, now = Date.now()) {
  return openPowerSemiIntent(token, id, attaraKey(secret), now);
}

type Stock = { regular_price: number | null; sale_price: number | null; available: number };
type Product = Stock & {
  product_type: string; business_category_id: string | null; currency: string;
  variations: (Stock & { id: string; combination_key: string })[];
};

// The storefront amount only tells us whether to ask for a fresh review.
// A price and stock count must come from SEN, including for a selected variant.
export function resolveAttaraPack(product: Product, categoryId: string, selection: Selection) {
  if (product.business_category_id !== categoryId || product.currency !== "BDT") return null;
  const variant = product.variations.find(row => row.id === selection.variationId);
  if (product.product_type === "variable" ? !variant : product.product_type !== "simple" || selection.variationId) return null;
  const stock = variant ?? product;
  const total = epsProductTotal(stock.sale_price ?? stock.regular_price, selection.quantity);
  if (!total || !(stock.available >= selection.quantity)) return null;
  return {
    total, option: variant?.combination_key, changed: total !== selection.total,
    unitPrice: stock.sale_price ?? stock.regular_price, available: Math.min(99, Math.floor(stock.available)),
  };
}
