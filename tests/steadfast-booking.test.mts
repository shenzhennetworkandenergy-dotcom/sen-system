import { test } from "node:test";
import assert from "node:assert/strict";
import { parcelFields, parseKilograms, requestParcel, readBooking } from "../lib/orders/steadfast-booking.ts";
import { courierOrderStatus } from "../lib/orders/courier-tracking.ts";

const parcel = { invoice: "SEN-ORD-100", pending: true, orderId: "order", name: "Local Recipient",
  phone: "+৮৮০ ১৭০০-০০০০০১", address: "17 Test Road, Dhaka", items: "Adapter × 2" };
const fields = parcelFields(parcel)!;
const keys = { apiKey: "mock", secret: "mock" };
const consignment = { invoice: parcel.invoice, consignment_id: 912345679, tracking_code: "DEMO1234567", cod_amount: "0.00" };

test("prepaid booking uses the assigned delivery snapshot and normalizes BD mobile numbers", () => {
  assert.equal(fields.recipient_phone, "01700000001");
  assert.equal(fields.cod_amount, 0);
  assert.equal(fields.item_description, parcel.items);
  for (const phone of ["123", "+991700000001", "01200000000", null]) assert.equal(parcelFields({ ...parcel, phone }), null);
  for (const key of ["address", "name", "items"]) assert.equal(parcelFields({ ...parcel, [key]: null }), null);
  for (const kg of ["0", "-2", "1e2", "NaN", "1000", "1.1111", ""]) assert.equal(parseKilograms(kg), null);
  assert.equal(parseKilograms("0.500"), 0.5);
});

test("one POST returns distinct consignment and tracking identifiers", async () => {
  let count = 0;
  const result = await requestParcel(fields, 0.5, keys, async (url, options) => {
    count++;
    assert.equal(url, "https://portal.packzy.com/api/v1/create_order");
    assert.equal(options?.method, "POST");
    assert.equal(options?.redirect, "error");
    assert.deepEqual(JSON.parse(String(options?.body)), { ...fields, note: "Packed weight: 0.5 kg" });
    return Response.json({ status: 200, consignment });
  });
  assert.equal(count, 1);
  assert.deepEqual(result, { status: "booked", id: "912345679", code: consignment.tracking_code, path: "t" });
});

test("a lost response, duplicate invoice, wrong parcel or unexpected COD never releases the booking", async () => {
  let count = 0;
  assert.equal((await requestParcel(fields, 1, keys, async () => { count++; throw Error("timeout"); })).status, "uncertain");
  assert.equal(count, 1);
  for (const changed of [{ invoice: "another" }, { tracking_code: "https://steadfast.com.bd/t/DEMO123" },
    { consignment_id: 0 }, { cod_amount: 10 }, { cod_amount: undefined }]) {
    assert.equal(readBooking({ status: 200, consignment: { ...consignment, ...changed } }, parcel.invoice).status, "uncertain");
  }
  for (const status of [409, 422, 503]) {
    const result = await requestParcel(fields, 1, keys, async () => Response.json({ errors: { invoice: ["duplicate"] } }, { status }));
    assert.equal(result.status, "uncertain");
  }
  assert.equal((await requestParcel(fields, 1, keys, async () => new Response(null, { status: 401 }))).status, "rejected");
});

test("generating the label does not ship the order", () => {
  assert.equal(courierOrderStatus("confirmed", "booked"), "preparing_delivery");
  assert.equal(courierOrderStatus("cancelled", "booked"), "cancelled");
  assert.equal(courierOrderStatus("received", "booked"), "received");
  assert.equal(courierOrderStatus("confirmed", "handed_off"), "on_the_way");
});
