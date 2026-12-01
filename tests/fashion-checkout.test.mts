import assert from "node:assert/strict";
import test from "node:test";
import { safeEpsProductResume } from "../lib/orders/eps-product-checkout.ts";
import {
  fashionExpressMode, fashionIntentCookie, fashionLocalMode, fashionResumePath, isFashionOrigin,
  openFashionIntent, readFashionSelection, sealFashionIntent,
} from "../lib/orders/fashion-checkout.ts";
import { openPowerSemiIntent, sealPowerSemiIntent } from "../lib/orders/powersemi-checkout.ts";

const product = "premium-black-layered-muslim-hijab";
const id = "20cd6bcb-d3ca-4bb8-8d45-f321cd913424";

test("Fashion limits checkout to the approved storefronts for each environment", () => {
  assert.equal(fashionLocalMode("http://127.0.0.1:3035", false), true);
  assert.equal(fashionLocalMode("http://127.0.0.1:3035", true), false);
  assert.equal(fashionLocalMode("https://www.sen.com.bd", false), false);
  assert.equal(isFashionOrigin("http://localhost:4300", true), true);
  assert.equal(isFashionOrigin("http://127.0.0.1:4300", true), true);
  assert.equal(isFashionOrigin("https://fashion.sen.com.bd", false), true);
  for (const origin of [
    null, "null", "http://localhost:4300", "https://fashion.shop.com.bd",
    "https://fashion.sen.com.bd.evil.test", "https://fashion.sen.com.bd:9443",
  ]) {
    assert.equal(isFashionOrigin(origin, false), false);
  }
  assert.equal(isFashionOrigin("https://fashion.sen.com.bd", true), false);
});

test("Fashion sends whole quantities and an exact BDT total to SEN", () => {
  const select = (quantity: string, unitPrice = "950.50", slug = product) =>
    new URLSearchParams({ product: slug, quantity, unit_price: unitPrice });
  assert.deepEqual(readFashionSelection(select("3")), { slug: product, quantity: 3, total: "2851.50" });
  assert.equal(readFashionSelection(select("99"))?.quantity, 99);
  for (const quantity of ["", "0", "100", "2.5", "2e0", "01", "-2"]) {
    assert.equal(readFashionSelection(select(quantity)), null);
  }
  assert.equal(readFashionSelection(select("3", "0")), null);
  assert.equal(readFashionSelection(select("3", "950.50", "../login")), null);
  const duplicate = select("3");
  duplicate.append("quantity", "1");
  assert.equal(readFashionSelection(duplicate), null);
});

test("Fashion intents survive sign-in and cannot be shared with PowerSemi", () => {
  const intent = { id, slug: product, expires: 2_000, quantity: 3, total: "2851.50" };
  const secret = "local-test-key";
  const token = sealFashionIntent(intent, secret);
  assert.deepEqual(openFashionIntent(token, id, secret, 1_999), intent);
  assert.equal(openFashionIntent(token, id, secret, 2_000), null);
  assert.equal(openFashionIntent(token, id, "different-test-key", 1_999), null);
  assert.equal(openPowerSemiIntent(token, id, secret, 1_999), null);
  assert.equal(openFashionIntent(sealPowerSemiIntent(intent, secret), id, secret, 1_999), null);
  assert.equal(fashionIntentCookie(false), "__Host-sen-fashion-intent");
  assert.equal(safeEpsProductResume(fashionResumePath(id)), fashionResumePath(id));
  assert.equal(safeEpsProductResume(fashionResumePath(id) + "&request=wrong"), null);
  assert.equal(safeEpsProductResume("https://other.example" + fashionResumePath(id)), null);
});

test("Express checkout skips review only for the unchanged price and a usable default address", () => {
  assert.equal(fashionExpressMode("2851.50", "2851.50", true), "auto");
  assert.equal(fashionExpressMode("2851.50", "2851.50", false), "review");
  assert.equal(fashionExpressMode("2997.00", "2851.50", true), "review");
});
