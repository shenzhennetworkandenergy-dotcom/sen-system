import assert from "node:assert/strict";
import test from "node:test";

import {
  fitQuotationRows,
  paginateQuotationItems,
  resolveQuotationItemAmounts,
  resolveQuotationTotals,
} from "../lib/quotations/document.ts";

const space = { first: 480, continuation: 800, closing: 400 };

test("restores breathing room only when it costs no extra sheets", () => {
  assert.deepEqual(fitQuotationRows([70], space), { ends: [1], padding: 4 });
  assert.deepEqual(fitQuotationRows([78], space), { ends: [1], padding: 1 });
  assert.deepEqual(fitQuotationRows([80], space), { ends: [1], padding: 0 });
  for (let count = 1; count <= 100; count++) {
    const rows = Array.from({length: count}, (_, i) => 44 + (i * 21) % 78);
    const { ends, padding } = fitQuotationRows(rows, space);
    assert.equal(ends.length, paginateQuotationItems(rows, space).length);
    assert.deepEqual(ends, paginateQuotationItems(rows.map(h => h + 2 * padding), space));
  }
});

test("continuations fill all available space while the last page reserves the closing block", () => {
  const pages = (count: number) => paginateQuotationItems(Array(count).fill(80), space);
  assert.deepEqual(pages(28), [6, 16, 26, 28]);
  assert.deepEqual(pages(65), [6, 16, 26, 36, 46, 56, 64, 65]);
  assert.deepEqual(pages(100), [6, 16, 26, 36, 46, 56, 66, 76, 86, 96, 100]);
  assert.deepEqual(pages(1), [1]);
  assert.deepEqual(pages(0), [0]);
});

test("wrapped names move intact and closing space is measured, including bank details", () => {
  const heights = [200, 200, 120, 260, 220, 200, 150];
  assert.deepEqual(paginateQuotationItems(heights, space), [2, 6, 7]);
  assert.deepEqual(paginateQuotationItems([240, 240], { ...space, closing: 0 }), [2]);
  assert.deepEqual(paginateQuotationItems([240, 240], space), [1, 2]);
  assert.deepEqual(paginateQuotationItems([240, 240], { ...space, closing: 600 }), [2, 2]);
  assert.deepEqual(paginateQuotationItems([490], space), [0, 1, 1]);
});

test("every middle page fits the maximum whole rows and preserves the original row order", () => {
  for (let n = 1; n <= 100; n++) {
    const heights = Array.from({ length: n }, (_, i) => 44.5 + (i * 27) % 89);
    const ends = paginateQuotationItems(heights, space);
    let start = 0;
    for (const [page, end] of ends.entries()) {
      const used = heights.slice(start, end).reduce((a, b) => a + b, 0);
      const room = page === 0 ? space.first : space.continuation;
      assert.ok(end > start && end <= n);
      if (end === n) assert.ok(used + space.closing <= room);
      else {
        assert.ok(used <= room);
        assert.ok(used + heights[end] + (end === n - 1 ? space.closing : 0) > room);
      }
      start = end;
    }
    assert.equal(start, n);
  }
});

test("calculates legacy item amounts from target price and quantity", () => {
  assert.deepEqual(
    resolveQuotationItemAmounts({
      quantity: 3,
      target_price: 1250,
      unit_price: null,
      line_total: null,
    }),
    { unitPrice: 1250, lineTotal: 3750 },
  );
});

test("calculates legacy quotation totals from items, discount, and tax", () => {
  const totals = resolveQuotationTotals(
    {
      subtotal: null,
      discount_amount: 500,
      tax_amount: 250,
      total_amount: null,
    },
    [
      { quantity: 2, target_price: 1000, unit_price: null, line_total: null },
      { quantity: 1, target_price: 3000, unit_price: null, line_total: null },
    ],
  );

  assert.deepEqual(totals, {
    subtotal: 5000,
    discount: 500,
    tax: 250,
    total: 4750,
  });
});

test("preserves stored commercial totals", () => {
  assert.deepEqual(
    resolveQuotationTotals(
      {
        subtotal: 10000,
        discount_amount: 750,
        tax_amount: 400,
        total_amount: 9650,
      },
      [],
    ),
    { subtotal: 10000, discount: 750, tax: 400, total: 9650 },
  );
});
