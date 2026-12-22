import assert from "node:assert/strict";
import test from "node:test";
import { productSearchPattern, productSuggestions, type ProductSuggestion } from "../lib/inventory/product-suggestions.ts";

const product = (name: string, sku: string): ProductSuggestion => ({
  id: sku, name, sku, model_number: null, status: "draft", brand: "Huawei",
});

test("suggestions sort names alphabetically across cases and use SKU as a tie breaker", () => {
  const matches = [
    product("Huawei Switch 10", "S10"), product("Huawei Switch 2", "S2"),
    product("Huawei Router", "R2"), product("huawei router", "R1"),
  ];
  assert.deepEqual(productSuggestions(matches).products.map(p => p.sku), ["R1", "R2", "S2", "S10"]);
});

test("sort before limiting and only expose product search fields", () => {
  const rows = Array.from({length: 26}, (_, i) => ({ ...product("Router " + (26 - i), String(26 - i)), purchase_cost: 5 }));
  const { products, total } = productSuggestions(rows);
  assert.equal(total, 26);
  assert.equal(products.length, 20);
  assert.deepEqual(products[0], product("Router 1", "1"));
  assert.equal(products.at(-1)?.name, "Router 20");
  assert.deepEqual(productSuggestions([]), { products: [], total: 0 });
});

test("search treats SKU underscores and percent signs literally", () => {
  assert.equal(productSearchPattern(" SFP_10% "), "%SFP\\_10\\%%");
  assert.equal(productSearchPattern("Router (A,B)"), "%Router (A,B)%");
  assert.equal(productSearchPattern("   "), "");
  assert.equal(productSearchPattern("*"), "");
});
