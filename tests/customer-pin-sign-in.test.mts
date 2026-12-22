import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { customerPinPattern, normalizeCustomerPin } from "../lib/auth/customer-pin-format.ts";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("customer PIN input and server accept the same lengths, Bengali digits and leading zeros", () => {
  const pattern = new RegExp("^" + customerPinPattern + "$");
  for (const pin of ["0123", "১২৩৪৫", "০১2৩৪৫", "000012"]) {
    assert.ok(pattern.test(pin));
    assert.equal(normalizeCustomerPin(pin)?.length, pin.length);
  }
  assert.equal(normalizeCustomerPin("০১2৩৪৫"), "012345");
  for (const invalid of ["", "123", "0000000", "123a56", "123 56"]) {
    assert.ok(!pattern.test(invalid));
    assert.equal(normalizeCustomerPin(invalid), null);
  }
});

test("admin shares the PIN sign-in option and the email code remains a separate form", () => {
  const share = source("../app/admin/users/[id]/CustomerLoginCredentials.tsx");
  const page = source("../app/login/page.tsx");
  const form = source("../app/login/CustomerEmailSignIn.tsx");
  assert.ok(share.includes("/login?method=pin"));
  assert.ok(share.includes("Login page: ${loginUrl}\\nUsername: ${credentials.username}\\nLogin PIN: ${credentials.password}"));
  assert.ok(page.includes('startWithPin={params.method === "pin"}'));
  assert.ok(form.includes("pinEnabled && startWithPin"));
  const pin = form.slice(form.indexOf("function PinForm"), form.indexOf("function CodeForm"));
  assert.match(pin, /signInWithCustomerPin\.bind/);
  assert.match(pin, /name="pin" type="password"/);
  assert.match(pin, /pattern=\{customerPinPattern\}/);
  assert.doesNotMatch(pin, /requestSubmit|one-time-code/);
  assert.match(form, /verifyCustomerEmailCode\.bind/);
  assert.match(form, /autoComplete="one-time-code"/);
});

test("PIN sign-in enforces the attempt budget and active customer check before binding a session", () => {
  const actions = source("../app/login/customer-email-actions.ts");
  const pin = actions.slice(actions.indexOf("function signInWithCustomerPin"), actions.indexOf("function verifyCustomerEmailCode"));
  assert.match(pin, /customerPinEnabled\(\)/);
  assert.match(pin, /findCustomerPinLogin[\s\S]+allowCustomerPinAttempt[\s\S]+auth\.signInWithPassword/);
  assert.match(pin, /password: customerPinPassword\(identity, pin\)/);
  assert.match(pin, /accountForLogin[\s\S]+account\.role !== "customer"[\s\S]+establishPortalSession[\s\S]+clearCustomerPinAttempts/);
  assert.doesNotMatch(pin, /generateLink|verifyOtp|sendCustomerEmailCode/);
});
