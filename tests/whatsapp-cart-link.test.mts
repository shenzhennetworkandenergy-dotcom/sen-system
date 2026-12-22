import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { matchesPreparedItems, orderCartPath, orderIdFromPath, validOrderLines } from "../lib/whatsapp/cart-link.ts";

const first = { product_id: randomUUID(), variation_id: null, price: 3500, quantity: 1, existing: 0 };
const second = { product_id: randomUUID(), variation_id: randomUUID(), price: 1200.15, quantity: 2, existing: 1 };

test("order login only resumes an exact local cart link", () => {
  const id = randomUUID();
  assert.equal(orderIdFromPath(orderCartPath(id)), id);
  for (const path of ["//example.com", "/cart?order=", "/cart?order=" + id + "&next=/admin",
    "/cart?order=" + id + "#x", "/cart?order=../", [id], undefined]) {
    assert.equal(orderIdFromPath(path), null);
    assert.equal(orderCartPath(path), null);
  }
});

test("order requests reject duplicates, invalid quantities, bogus prices and invalid variations", () => {
  assert.ok(validOrderLines([first, second, { ...second, variation_id: randomUUID() }]));
  for (const lines of [null, [], [first, first], [second, second], [{ ...first, quantity: 0 }],
    [{ ...first, quantity: 100 }], [{ ...first, quantity: 1.5 }], [{ ...second, price: Infinity }],
    [{ ...first, existing: -1 }], [{ ...first, variation_id: "" }],
    Array.from({length:26}, () => ({ ...first, product_id: randomUUID() }))]) {
    assert.equal(validOrderLines(lines), false);
  }
});

test("order view keeps unrelated items out and fails closed on stale prices or quantities", () => {
  const ids = [randomUUID(), randomUUID()];
  const items = [{ id: ids[1], quantity: 2, lineTotal: 2400.30 }, { id: ids[0], quantity: 1, lineTotal: 3500 },
    { id: randomUUID(), quantity: 1, lineTotal: 580 }];
  assert.ok(matchesPreparedItems([first, second], ids, items));
  assert.equal(matchesPreparedItems([first, second], ids, items.slice(1)), false);
  assert.equal(matchesPreparedItems([first, { ...second, price: 1200 }], ids, items), false);
  assert.equal(matchesPreparedItems([first, { ...second, quantity: 1 }], ids, items), false);
  assert.equal(matchesPreparedItems([first], ids, items), false);
});
