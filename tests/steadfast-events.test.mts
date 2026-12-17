import assert from "node:assert/strict";
import { test } from "node:test";
import { latestSteadfastStage, mergeSteadfastEvents, parseSteadfastHistory, parseSteadfastWebhook, steadfastStage } from "../lib/orders/steadfast-events.ts";

test("carrier scan retains its checkpoint time in Dhaka and excludes phone numbers", () => {
  const event = parseSteadfastWebhook({
    notification_type: "tracking_update", consignment_id: 1234, invoice: "SEN-ORD-100",
    tracking_message: "Received at Dhaka hub. Rider 01700000001", updated_at: "2026-12-17 14:30:00",
  });
  assert.deepEqual(event, {
    kind: "tracking_update", consignment: "1234", invoice: "SEN-ORD-100", status: "",
    message: "Received at Dhaka hub. Rider", time: "2026-12-17T08:30:00.000Z",
  });
  assert.equal(parseSteadfastWebhook({ notification_type: "payment_request" }), "ignored");
  assert.equal(parseSteadfastWebhook({ notification_type: "tracking_update", consignment_id: 1234 }), null);
});

test("history must match the linked consignment and repeated scans appear once", () => {
  const history = {
    tracking: [
      { consignment_id: 1234, text: "Booked", created_at: "2026-12-17 13:20:00" },
      { consignment_id: 1234, text: "Dhaka hub", created_at: "2026-12-17 14:20:00" },
    ],
  };
  assert.deepEqual(parseSteadfastHistory(history, "1235"), []);
  const events = parseSteadfastHistory(history, "1234");
  const delivered = { occurred_at: "2026-12-17T09:00:00.000Z", message: "Delivered", provider_status: "delivered" };
  assert.deepEqual(mergeSteadfastEvents([events[1], delivered], events).map(event => event.message),
    ["Delivered", "Dhaka hub", "Booked"]);
});

test("partial delivery and cancellation are distinct from complete delivery", () => {
  assert.equal(steadfastStage("partial_delivered"), "partial_delivery");
  assert.equal(steadfastStage("cancelled"), "courier_cancelled");
  assert.equal(steadfastStage("delivered_approval_pending"), "delivery_pending");
  assert.equal(steadfastStage("constructor"), undefined);
});

test("explicit courier scans show movement before a formal delivery status", () => {
  const scan = { occurred_at: "2026-12-17T09:00:00Z", message: "Out for delivery from Dhaka hub", provider_status: "" };
  const pending = { occurred_at: "2026-12-17T08:00:00Z", message: "Booked", provider_status: "pending" };
  assert.equal(latestSteadfastStage([scan, pending]), "out_for_delivery");
  assert.equal(latestSteadfastStage([scan, { ...pending, provider_status: "delivered" }]), "delivered");
});
