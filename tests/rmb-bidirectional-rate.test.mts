import assert from "node:assert/strict";
import test from "node:test";

import { formatRmbForeignAmount, normalizeBdt, quoteRmb } from "../lib/rmb-payments/calculations.ts";

test("the entered BDT budget includes the service charge and survives the database calculation", () => {
  for (const [bdt, rate, service, foreign] of [
    ["200000", "20.15", null, "9925.558313"],
    ["220000", "20.15", null, "10918.114144"],
    ["220000", "20.15", "4", "10498.186677"],
    ["220000", "20.10", "4", "10524.301569"],
    ["200000", "3413", null, "58.599473"],
    ["200000", "3413", "4", "56.345647"],
  ] as const) {
    const reverse = quoteRmb({ bdt }, rate, service);
    assert.equal(reverse?.foreign, foreign);
    assert.equal(reverse?.payable, bdt + ".00");
    assert.deepEqual(quoteRmb({ foreign }, rate, service), reverse);
  }
});

test("forward pricing uses the agreed rate and does not round intermediate amounts", () => {
  assert.deepEqual(quoteRmb({ foreign: "13500" }, "20.1", "4"), {
    foreign: "13500.000000", payable: "282204.00", service: "540.000000000000", adjusted: "14040.000000000000",
  });
  assert.equal(quoteRmb({ foreign: "13500.01115" }, "20.15", null)?.foreign, "13500.011150");
  assert.equal(quoteRmb({ foreign: "1" }, "1.005", null)?.payable, "1.01");
  assert.equal(quoteRmb({ foreign: "1" }, "1", "0.4999")?.payable, "1.00");
  assert.equal(quoteRmb({ foreign: "1" }, "1", "0.5")?.payable, "1.01");
  assert.equal(formatRmbForeignAmount("13500.011150"), "13,500.01115");
  assert.equal(formatRmbForeignAmount("13500"), "13,500.0000");
});

test("typing or pasting grouped taka in English or Bengali works", () => {
  for (const bdt of ["220000", "220,000.00", "2,20,000", "২,২০,০০০.০০"]) {
    assert.equal(normalizeBdt(bdt), "220000.00");
    assert.equal(quoteRmb({ bdt }, "20.15", null)?.foreign, "10918.114144");
  }
  assert.equal(normalizeBdt("১,০০,০০০.৫"), "100000.50");
});

test("rejects incomplete, negative, out-of-range and unrepresentable quotes", () => {
  for (const bdt of ["", "0", "-1", "0.001", "1e3", "1,23", "1,23,4", "1.2.3", "NaN", "Infinity", "1".repeat(19)]) {
    assert.equal(quoteRmb({ bdt }, "20.15", null), null);
  }
  for (const rate of ["", "0", "-0.5", "1.1234567", "1".repeat(13)]) {
    assert.equal(quoteRmb({ bdt: "220000" }, rate, null), null);
  }
  for (const service of ["", "-1", "0", "100.01", "4.00101"]) {
    assert.equal(quoteRmb({ foreign: "10" }, "20.15", service), null);
  }
  assert.equal(quoteRmb({ foreign: "1.1234567" }, "20.15", null), null);
  assert.equal(quoteRmb({ bdt: "0.01" }, "20000", null), null);
  assert.equal(quoteRmb({ bdt: "100000000" }, "0.000001", null), null);
});

test("fractional rates and charge changes preserve even a one-poisha budget", () => {
  for (const rate of ["0.000001", "20.123456", "128.45", "3413.000001"]) {
    for (const service of [null, "0.0001", "4.5", "99.9999", "100"]) {
      for (const bdt of ["0.01", "0.99", "1000.01", "220000.55", "9999999.99"]) {
        const reverse = quoteRmb({ bdt }, rate, service);
        assert.ok(reverse);
        assert.equal(quoteRmb({ foreign: reverse.foreign }, rate, service)?.payable, bdt);
      }
    }
  }
});
