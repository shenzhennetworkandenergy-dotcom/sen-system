import assert from "node:assert/strict";
import test from "node:test";
import { openAttaraIntent, readAttaraSelection, resolveAttaraPack, sealAttaraIntent, attaraResumePath } from "../lib/orders/attara-checkout.ts";
import { openPowerSemiIntent } from "../lib/orders/powersemi-checkout.ts";
import { openFashionIntent } from "../lib/orders/fashion-checkout.ts";
import { safeEpsProductResume } from "../lib/orders/eps-product-checkout.ts";

const id = "601d3bd8-651b-4d47-a6f9-309d69b2c5f1";
const variant = "fef88129-9193-47d3-acbc-ced5b0cf61f0";
const query = "slug=al-attara-combo-pack&quantity=2&expected_total=2700";
const pack = readAttaraSelection(new URLSearchParams(query))!;
const price = { regular_price: 1500, sale_price: 1350, available: 3 };
const product = { ...price, business_category_id: "attar", currency: "BDT", product_type: "simple", variations: [] };

test("the SEN handoff validates a unique pack, quantity, amount and optional variant", () => {
  assert.deepEqual(pack, { slug: "al-attara-combo-pack", quantity: 2, total: "2700.00" });
  for (const bad of [query+"&slug=test", query+"&quantity=1", query+"&variation_id=bad", query.replace("=2&","=100&"),
    query.replace("=2&","=1.5&"),query.replace("2700","0"),query.replace("2700","1e3"),query.replace("al-attara","//other.tld/")]) {
    assert.equal(readAttaraSelection(new URLSearchParams(bad)), null, bad);
  }
});

test("only an unexpired matching Al Attara intent can resume through SEN login", () => {
  const option = readAttaraSelection(new URLSearchParams(query+"&variation_id="+variant))!;
  const intent = { ...option, id, expires: 50000 };
  const token = sealAttaraIntent(intent, "fixture");
  assert.deepEqual(openAttaraIntent(token, id, "fixture", 49999), intent);
  assert.equal(openAttaraIntent(token, id, "fixture", 50000), null);
  assert.equal(openAttaraIntent(token, variant, "fixture", 49999), null);
  assert.equal(openAttaraIntent("x"+token, id, "fixture", 49999), null);
  assert.equal(openPowerSemiIntent(token, id, "fixture", 49999), null);
  assert.equal(openFashionIntent(token, id, "fixture", 49999), null);
  assert.equal(safeEpsProductResume(attaraResumePath(id)), attaraResumePath(id));
  assert.equal(safeEpsProductResume(attaraResumePath(id)+"&next=/admin"), null);
});

test("the central price wins, a changed total requires review and stock cannot be oversold", () => {
  assert.equal(resolveAttaraPack(product, "attar", pack)?.changed, false);
  const stale = resolveAttaraPack(product, "attar", { ...pack, total: "1.00" });
  assert.equal(stale?.total,"2700.00");
  assert.equal(stale?.changed,true);
  assert.equal(resolveAttaraPack(product, "other", pack), null);
  assert.equal(resolveAttaraPack({ ...product, currency: "USD" }, "attar", pack), null);
  assert.equal(resolveAttaraPack({ ...product, available: 1 }, "attar", pack), null);
  assert.equal(resolveAttaraPack(product, "attar", { ...pack, variationId: variant }), null);
  const variable = { ...product, product_type: "variable", variations: [{ ...price, id: variant, sale_price: 900, combination_key: "15 ml" }] };
  assert.equal(resolveAttaraPack(variable, "attar", pack), null);
  assert.equal(resolveAttaraPack(variable, "attar", { ...pack, variationId: variant })?.total, "1800.00");
});
