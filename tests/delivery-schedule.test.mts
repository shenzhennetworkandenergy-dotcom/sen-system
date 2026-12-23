import assert from "node:assert/strict";
import test from "node:test";

import { destinationDistrict, groupSchedule, type DeliverySummary } from "../lib/orders/delivery-schedule.ts";

test("delivery district uses structured data or a district at the end of a shipping address", () => {
  assert.equal(destinationDistrict({ address_line_1: "24 Demo Road, Dhaka 1205, Bangladesh", city: "Not specified", country_code: "BD" }), "Dhaka");
  assert.equal(destinationDistrict({ district: "Natore", city: "Dhaka" }), "Natore");
  assert.equal(destinationDistrict({ district_code: "DHA" }), "Dhaka");
  assert.equal(destinationDistrict({ address_line_1: "Dhaka Road, Mymensingh-2200", region: "Dhaka" }), "Mymensingh");
  assert.equal(destinationDistrict({ address_line_2: "জেলা নাটোর", city: "N/A" }), "নাটোর");
  assert.equal(destinationDistrict({ address_line_1: "কাজী ভবন, ঢাকা ১২০৫" }), "ঢাকা");
  assert.equal(destinationDistrict({ city: "Dhaka Road", address_line_1: "51, Natore Road" }), null);
  assert.equal(destinationDistrict({ city: "Dhaka", country_code: "IN" }), null);
  assert.equal(destinationDistrict(null), null);
});

const today = "2026-12-23", tomorrow = "2026-12-24";
function job(id: string, date = today, status = "PENDING", work_type = "PRODUCT_DELIVERY") {
  return { id, occurrence_date: date, status, work_type };
}
function summary(hour: number): DeliverySummary {
  return { queuedAt: today + "T" + hour + ":30:00Z", district: "Natore", orderNumber: "ORD", hasChallan: false, stockReleased: false, items: [] };
}
const orders = new Map([["earlier", summary(10)], ["latest", summary(12)], ["yesterday", summary(11)], ["older", summary(10)]]);

test("latest delivery leads each due list, retaining other work and future dates", () => {
  const schedule = groupSchedule([
    job("general", today, "PENDING", "GENERAL"), job("earlier"), job("latest"),
    job("older", "2026-12-20"), job("yesterday", "2026-12-22"), job("future", tomorrow),
    job("later", "2026-12-31"), job("reported", today, "COMPLETED", "GENERAL"),
  ], today, tomorrow, orders);
  assert.deepEqual(schedule.due.map(item => item.id), ["latest", "earlier", "general", "reported"]);
  assert.deepEqual(schedule.overdue.map(item => item.id), ["yesterday", "older"]);
  assert.equal(schedule.pending, 3);
  assert.equal(schedule.totalPending, 5);
  assert.equal(schedule.tomorrow[0].id, "future");
  assert.equal(schedule.upcoming[0].id, "later");
});

test("each handoff removes exactly one active delivery and leaves a completed record", () => {
  const rows = [job("earlier"), job("latest")];
  for (const pending of [2, 1, 0]) {
    const schedule = groupSchedule(rows, today, tomorrow, orders);
    assert.equal(schedule.totalPending, pending);
    assert.equal(schedule.due.length, pending);
    assert.equal(schedule.completed.length, 2 - pending);
    if (pending) rows[pending - 1].status = "COMPLETED";
  }
});

test("an overdue handoff completed today is only in history", () => {
  const history = groupSchedule([job("yesterday", "2026-12-22", "COMPLETED")], today, tomorrow, orders);
  assert.equal(history.totalPending, 0);
  assert.deepEqual(history.overdue, []);
  assert.deepEqual(history.due, []);
  assert.equal(history.completed[0].id, "yesterday");
});
