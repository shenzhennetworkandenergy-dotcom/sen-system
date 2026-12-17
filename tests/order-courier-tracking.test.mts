import assert from "node:assert/strict";
import { test } from "node:test";
import { courierOrderStatus, parseSteadfastTracking, steadfastTrackingUrl } from "../lib/orders/courier-tracking.ts";

test("Steadfast accepts short codes, long codes and official tracking links", () => {
  assert.deepEqual(parseSteadfastTracking(" SENDEMO123 "), { code: "SENDEMO123", path: "t" });
  assert.deepEqual(parseSteadfastTracking("A".repeat(24)), { code: "A".repeat(24), path: "tl" });
  assert.deepEqual(parseSteadfastTracking("https://www.steadfast.com.bd/tl/SENDEMO123?locale=bn"), { code: "SENDEMO123", path: "tl" });
  assert.equal(steadfastTrackingUrl({ tracking_code: "SENDEMO123", tracking_path: "tl" }), "https://steadfast.com.bd/tl/SENDEMO123");
});

test("tracking input does not link to untrusted destinations or invalid codes", () => {
  for (const value of ["", "123", "https://example.com/t/SENDEMO123", "https://steadfast.com.bd.example.com/t/SENDEMO123",
    "https://steadfast.com.bd@other.example/t/SENDEMO123", "http://steadfast.com.bd/t/SENDEMO123",
    "https://steadfast.com.bd/t/abc%2f123", "https://steadfast.com.bd/user/api"]) {
    assert.equal(parseSteadfastTracking(value), null);
  }
});

test("courier updates drive display while preserving confirmed receipt and cancellation", () => {
  assert.equal(courierOrderStatus("confirmed", undefined), "confirmed");
  assert.equal(courierOrderStatus("confirmed", "handed_off"), "on_the_way");
  assert.equal(courierOrderStatus("confirmed", "delivered"), "delivered");
  assert.equal(courierOrderStatus("confirmed", "on_hold"), "courier_on_hold");
  assert.equal(courierOrderStatus("on_the_way", "returned"), "courier_returned");
  assert.equal(courierOrderStatus("received", "delivered"), "received");
  assert.equal(courierOrderStatus("cancelled", "delivered"), "cancelled");
});
