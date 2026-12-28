import assert from "node:assert/strict";
import test from "node:test";
import { matchingCache, readSteadfast } from "../lib/orders/steadfast-api.ts";
import {
  latestSteadfastStage, mergeSteadfastEvents, parseSteadfastStatus, parseSteadfastWebhook,
  publicTrackingMessage, steadfastScanStage, type SteadfastEvent,
} from "../lib/orders/steadfast-events.ts";
import { customerOrderCounts, customerProgress, hasActiveCourier } from "../lib/orders/customer-progress.ts";

const ref = { order_id: "example", invoice: "SEN-001", consignment_id: "123456", tracking_code: "TEST1234" };
const keys = { apiKey: "local", secret: "only" };
function scan(message: string, time: string, status = ""): SteadfastEvent {
  return { occurred_at: "2026-12-" + time + ":00+06:00", message, provider_status: status };
}
const start = scan("Status has been updated as pending", "23T18:40", "pending");
const delayed = scan("Delivery attempt failed: receiver unavailable. Rescheduled to 26 Dec.", "25T17:26");
const complete = scan("Consignment marked as delivered by rider.", "26T14:44");

test("a manual unpaid parcel follows all warehouse, dispatch, rider, failed attempt and delivered scans", () => {
  const history = [
    scan("Consignment sent to FULFILLMENT WAREHOUSE. Dispatch ID: 501", "23T20:26"),
    scan("Consignment has been received at FULFILLMENT WAREHOUSE.", "23T22:04"),
    scan("Consignment sent to MYMENSINGH. Dispatch ID: 502", "23T23:52"),
    scan("Consignment has been received at MYMENSINGH.", "24T08:41"),
    scan("Consignment sent to ISHWARGANJ (MYMENSINGH). Dispatch ID: 503", "24T09:08"),
    scan("Consignment has been received at ISHWARGANJ (MYMENSINGH).", "24T19:34"),
    scan("Assigned to rider.", "25T10:36"),
  ];
  const pending = mergeSteadfastEvents([start], history);
  assert.equal(latestSteadfastStage(pending), "out_for_delivery");
  assert.equal(latestSteadfastStage([delayed, ...pending]), "on_hold");
  const merged = mergeSteadfastEvents([complete, delayed, ...pending], [
    ...history, { ...complete, occurred_at: "2026-12-26T08:44:00.000Z" },
  ]);
  assert.equal(merged.length, 10);
  assert.equal(merged[0].message, complete.message);
  assert.equal(latestSteadfastStage(merged, "pending"), "delivered");
  const status = "confirmed";
  const progress = customerProgress({ status }, undefined, latestSteadfastStage(merged));
  const order = { status, progress, courier: { trackingCode: "TEST1234", delayed: false } };
  assert.deepEqual(customerOrderCounts([order, { status, progress: "sales_returned" }]), { active: 0, delivered: 1 });
  assert.ok(!hasActiveCourier([order]));
  assert.ok(hasActiveCourier([{ ...order, progress: "on_the_way" }]));
});

test("no false delivery from a hub, negated, partial, pending, or failed attempt", () => {
  for (const message of ["Received at Ishwarganj.", "Not delivered", "Will be delivered by rider.",
    "Delivery attempt failed: not delivered.", "Partially delivered", "Delivered approval pending", "Returned to sender"]) {
    assert.notEqual(steadfastScanStage(message), "delivered");
  }
  for (const [status, stage] of [["partial_delivered", "partial_delivery"], ["cancelled", "courier_cancelled"],
    ["returned", "returned"], ["delivered_approval_pending", "delivery_pending"]]) {
    assert.equal(latestSteadfastStage([{ ...complete, provider_status: status }, start]), stage);
  }
  assert.equal(latestSteadfastStage([scan("Received at hub", "26T17:00"), complete]), "delivered");
  assert.equal(latestSteadfastStage([start], "delivered"), "delivered");
  assert.equal(latestSteadfastStage([start], "partial_delivered"), "partial_delivery");
  assert.equal(latestSteadfastStage([start], "delivered_approval_pending"), "delivery_pending");
  assert.equal(customerProgress({ status: "cancelled" }, undefined, "delivered"), "cancelled");
});

test("status and history recover a missed webhook without inventing delivery time, leaking notes or losing cached scans", async () => {
  const urls: string[] = [];
  const sent: typeof fetch = async (url, opts) => {
    assert.equal(opts?.method, "GET");
    assert.equal(opts?.redirect, "error");
    assert.equal(opts?.cache, "no-store");
    urls.push(String(url).split("/v1/")[1]);
    return Response.json(String(url).includes("status_by_cid") ? {status: 200, delivery_status: "delivered"} :
      { tracking: [{ consignment_id: 123456, text: "Received at Dhaka. Rider note: private", created_at: "2026-12-23 19:00:00" }] });
  };
  const result = await readSteadfast(ref, undefined, keys, sent);
  assert.deepEqual(urls, ["status_by_cid/123456", "trackings_by_invoice/SEN-001"]);
  assert.equal(result.delivery_status, "delivered");
  assert.equal(result.history.length, 1);
  assert.equal(result.history[0].message, "Received at Dhaka.");
  assert.equal(result.history[0].occurred_at, "2026-12-23T13:00:00.000Z");
  assert.equal(latestSteadfastStage(result.history, result.delivery_status), "delivered");
  for (const failure of [async () => Response.json({}, { status: 429 }), async () => { throw Error("offline"); }]) {
    const cached = await readSteadfast(ref, result, keys, failure);
    assert.equal(cached.delivery_status, "delivered");
    assert.deepEqual(cached.history, result.history);
    assert.equal(cached.status_checked_at, result.status_checked_at);
  }
  assert.equal(matchingCache({ ...ref, tracking_code: "NEW1234" }, result), undefined);
  assert.equal(matchingCache({ ...ref, consignment_id: "999" }, result), undefined);
  assert.equal(matchingCache({ ...ref, order_id: "other" }, result), undefined);
});

test("an ID-less manual booking uses only the verified code, and mismatched carrier responses are rejected", async () => {
  const result = await readSteadfast({ ...ref, consignment_id: null }, undefined, keys, async url => {
    assert.ok(String(url).endsWith("/status_by_trackingcode/TEST1234"));
    return Response.json({status: 200, delivery_status: "Delivered"});
  });
  assert.equal(result.delivery_status, "delivered");
  assert.equal(result.history.length, 0);
  for (const fields of [{status: 401}, {consignment_id: 8888}, {tracking_code: "DIFFERENT"}]) {
    assert.equal(parseSteadfastStatus({status: 200, delivery_status: "delivered", ...fields}, "1234", "DEMO001"), "");
  }
});

test("tracking webhooks support status-only variants, sanitization and exact times", () => {
  const event = parseSteadfastWebhook({ delivery_status: "DELIVERED", consignment_id: 123456,
    invoice: ref.invoice, created_at: "2026-12-26 14:44:00" });
  assert.ok(event && event !== "ignored");
  assert.equal(event.status, "delivered");
  assert.equal(event.time, "2026-12-26T08:44:00.000Z");
  assert.equal(publicTrackingMessage("Attempt failed. Rescheduled. Rider note: contact 01800000000"), "Attempt failed. Rescheduled.");
});


test("a separate status-only callback and a rider scan within the same second merge without losing evidence", () => {
  const partialTime = { ...complete, occurred_at: "2026-12-26T08:44:00.123Z", provider_status: "delivered", message: "" };
  const merged = mergeSteadfastEvents([partialTime], [complete]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].message, complete.message);
  assert.equal(merged[0].provider_status, "delivered");
});

test("a stale status lookup does not undo the last confirmed delivery", async () => {
  const cache = { ...ref, history: [], checked_at: complete.occurred_at, status_checked_at: complete.occurred_at, delivery_status: "delivered" };
  const result = await readSteadfast(ref, cache, keys, async () => Response.json({ status: 200, delivery_status: "pending" }));
  assert.equal(result.delivery_status, "delivered");
  assert.equal(result.status_checked_at, cache.status_checked_at);
});
