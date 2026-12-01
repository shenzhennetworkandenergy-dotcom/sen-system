import { createHmac } from "node:crypto";
import { epsProductTotal, readEpsProductSelection } from "./eps-product-checkout.ts";
import { openPowerSemiIntent, sealPowerSemiIntent } from "./powersemi-checkout.ts";

export const fashionIntentTtl = 15 * 60;

export function fashionLocalMode(paymentOrigin: string, liveEnabled: boolean) {
  return !liveEnabled && ["localhost", "127.0.0.1"].includes(new URL(paymentOrigin).hostname);
}

export function isFashionOrigin(origin: string | null, local: boolean) {
  if (local) return origin === "http://localhost:4300" || origin === "http://127.0.0.1:4300";
  return origin === "https://fashion.sen.com.bd";
}

export function fashionResumePath(id: string) {
  return "/checkout/fashion?" + new URLSearchParams({ request: id });
}

export function fashionIntentCookie(local: boolean) {
  return local ? "sen-fashion-intent" : "__Host-sen-fashion-intent";
}

export function readFashionSelection(form: URLSearchParams) {
  if (["product", "quantity", "unit_price"].some((key) => form.getAll(key).length !== 1)) return null;
  const slug = form.get("product");
  const selection = readEpsProductSelection(form.get("quantity"), null);
  const unitPrice = form.get("unit_price");
  if (!slug || !/^[a-z0-9][a-z0-9_-]{0,179}$/.test(slug) || !selection ||
      !unitPrice || !/^\d{1,12}(?:\.\d{1,4})?$/.test(unitPrice)) return null;
  const total = epsProductTotal(Number(unitPrice), selection.quantity);
  return total ? { slug, quantity: selection.quantity, total } : null;
}

type Intent = NonNullable<ReturnType<typeof readFashionSelection>> & { id: string; expires: number };

function fashionKey(secret: string) {
  return createHmac("sha256", secret).update("sen-fashion-checkout:v1").digest("hex");
}

export function sealFashionIntent(intent: Intent, secret: string) {
  return sealPowerSemiIntent(intent, fashionKey(secret));
}

export function openFashionIntent(token: string | undefined, id: unknown, secret: string, now = Date.now()) {
  return openPowerSemiIntent(token, id, fashionKey(secret), now);
}

export function fashionExpressMode(currentTotal: string, selectedTotal: string, hasUsableDefaultAddress: boolean) {
  return currentTotal === selectedTotal && hasUsableDefaultAddress ? "auto" : "review";
}
