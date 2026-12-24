import assert from "node:assert/strict";
import test from "node:test";
import {
  customerOrderCounts, customerProgress, dashboardStage, isClosedOrder, orderMatchesFilter, orderProgressCopy, summarizeSalesReturns,
} from "../lib/orders/customer-progress.ts";

const confirmed = { status: "confirmed", customer_status: "awaiting_confirmation" };
const receipts = [{ received_at: "2026-12-22T19:40:00Z" }, { received_at: "2026-12-22T04:00:00Z" }];
function item(id: string, quantity: number, ...returns: number[]) {
  return { id, quantity, sales_return_items: returns.map((quantity) => ({ quantity })) };
}
const full = summarizeSalesReturns({ sales_returns: receipts, sales_order_items: [item("a", 1, 1)] });
const partial = summarizeSalesReturns({ sales_returns: receipts, sales_order_items: [item("a", 2, 1)] });

test("a received sales return closes only its own order, regardless of payment or courier progress", () => {
  assert.equal(full?.kind, "full");
  assert.equal(full?.date, "Dec 23, 2026");
  for (const status of ["confirmed", "shipped", "delivered", "cancelled"]) {
    const progress = customerProgress({ status, customer_status: "received" }, full, "delivered", true);
    assert.equal(orderProgressCopy(progress).label, "Sales returned");
    assert.ok(isClosedOrder(progress));
  }
  assert.equal(customerProgress(confirmed), "confirmed");
  assert.equal(customerProgress({ status: "cancelled" }, undefined, "delivered"), "cancelled");
  assert.ok(isClosedOrder("cancelled"));
});

test("partial returns keep the remaining order trackable, including unreturned lines with the same SKU", () => {
  const returned = summarizeSalesReturns({
    sales_returns: receipts, sales_order_items: [item("a", 1, 1, 1), item("b", 1)],
  });
  assert.equal(returned?.kind, "partial");
  assert.equal(partial?.quantities.get("a"), 1);
  assert.equal(customerProgress(confirmed, partial, "handed_off"), "on_the_way");
  assert.equal(isClosedOrder(customerProgress(confirmed, partial)), false);
});

test("multiple receipts are added by line at inventory precision, without treating an empty order as returned", () => {
  const returned = summarizeSalesReturns({
    sales_returns: receipts, sales_order_items: [item("a", 0.3, 0.1, 0.2), item("b", 0.0003, 0.0001, 0.0002)],
  });
  assert.equal(returned?.kind, "full");
  assert.equal(returned?.quantities.get("b"), 0.0003);
  assert.equal(summarizeSalesReturns({ sales_returns: [], sales_order_items: [item("a", 1)] }), undefined);
  assert.equal(summarizeSalesReturns({ sales_returns: receipts, sales_order_items: [] }), undefined);
  assert.equal(summarizeSalesReturns({ sales_returns: receipts, sales_order_items: [item("a", 0)] }), undefined);
});

test("confirmed sales and courier updates advance the four customer stages even with the initial default status", () => {
  for (const [status, expected] of [
    ["draft", 0], ["confirmed", 1], ["allocated", 1], ["processing", 1], ["packing", 1],
    ["partially_shipped", 2], ["shipped", 2], ["delivered", 3],
  ] as const) assert.equal(dashboardStage(customerProgress({ ...confirmed, status })), expected);
  assert.equal(customerProgress(confirmed, undefined, "booked"), "preparing_delivery");
  assert.equal(customerProgress(confirmed, undefined, "in_transit"), "on_the_way");
  assert.equal(customerProgress(confirmed, undefined, "delivered"), "delivered");
  assert.equal(customerProgress(confirmed, undefined, "returned"), "courier_returned");
  assert.equal(customerProgress({ ...confirmed, customer_status: "received" }, undefined, "booked"), "received");
  assert.equal(customerProgress({ status: "delivered" }, undefined, "in_transit"), "delivered");
});

test("counts ignore closed orders outside the five recent orders and don't count a partial return twice", () => {
  const orders = [
    { status: "confirmed", progress: customerProgress(confirmed) },
    { status: "confirmed", progress: customerProgress(confirmed, full) },
  ];
  assert.deepEqual(customerOrderCounts(orders), { active: 1, delivered: 0 });
  assert.deepEqual(customerOrderCounts([
    ...orders,
    { status: "confirmed", progress: customerProgress(confirmed, partial) },
    { status: "cancelled", progress: "cancelled" },
    { status: "draft", progress: "awaiting_confirmation" },
    { status: "confirmed", progress: customerProgress(confirmed, undefined, "delivered") },
    { status: "delivered", progress: customerProgress({ status: "delivered" }, full) },
  ]), { active: 2, delivered: 1 });
});

test("return filters distinguish full, partial and cancelled sales from regular confirmed orders", () => {
  const whole = { ...confirmed, progress: customerProgress(confirmed, full), returned: full };
  const part = { ...confirmed, progress: customerProgress(confirmed, partial), returned: partial };
  assert.ok(orderMatchesFilter(whole, "sales_returned"));
  assert.ok(!orderMatchesFilter(whole, "confirmed"));
  assert.ok(!orderMatchesFilter(whole, "active"));
  assert.ok(!orderMatchesFilter(whole, "cancelled"));
  assert.ok(orderMatchesFilter(part, "partially_returned"));
  assert.ok(orderMatchesFilter(part, "active"));
  assert.ok(!orderMatchesFilter(part, "sales_returned"));
  assert.ok(orderMatchesFilter({ status: "cancelled", progress: "cancelled" }, "cancelled"));
  assert.ok(orderMatchesFilter({ status: "confirmed", progress: "on_the_way" }, "shipped"));
});
