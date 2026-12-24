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
  const pin = form.slice(form.indexOf("function PinForm"), form.indexOf("function ActivatePinForm"));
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

test("email-first login shows the portal selector only in the staff password step", () => {
  const form = source("../app/login/CustomerEmailSignIn.tsx");
  const shell = source("../app/login/SignInShell.tsx");
  const actions = source("../app/login/customer-email-actions.ts");
  assert.match(shell, /sen-official-logo\.png/);
  assert.match(shell, /Welcome to/);
  assert.match(form, /autoComplete="username"/);
  assert.match(form, /id="staff-password"[\s\S]*?autoComplete="current-password"/);
  assert.doesNotMatch(form, /Use customer PIN|Already have a PIN/);
  const staff = form.slice(form.indexOf("function StaffForm"), form.indexOf("export function CustomerEmailSignIn"));
  assert.match(staff, /accountPortals\(role\)\.map[\s\S]*?type="radio" name="portal"/);
  assert.doesNotMatch(form.replace(staff, ""), /name="portal"/);
  assert.match(actions, /staffRoleForEmail\(db, email\)[\s\S]*?step: "password"/);
  assert.match(actions, /accountPortals\(account\.role\)\.includes\(portal\)[\s\S]*?establishPortalSession\(auth, data\.session, account, portal\)/);
});

test("setup is mailbox-verified and reminders and order OTPs cannot rotate an active PIN", () => {
  const actions = source("../app/login/customer-email-actions.ts");
  const reminder = actions.slice(actions.indexOf("if (box.active) {"), actions.indexOf("// An older credential"));
  assert.match(reminder, /claimReminder[\s\S]+readDeliveryPin[\s\S]+sendCustomerEmailCode/);
  assert.doesNotMatch(reminder, /updateUserById|generateCustomerPin/);
  const order = actions.slice(actions.indexOf("function startOrderSignIn"), actions.indexOf("function signInStaffFromEmail"));
  assert.match(order, /orderLoginCustomer[\s\S]+sendChallenge\(customer\.email, newCustomerEmailCode\(\)\)/);
  assert.doesNotMatch(order, /startEmailSignIn|saveDeliveryPin/);
  const activate = actions.slice(actions.indexOf("function activateCustomerPin"));
  assert.match(activate, /consume_customer_email_sign_in_code[\s\S]+normalizeSignInEmail\(expectedEmail\)[\s\S]+box.active[\s\S]+createUser/);
  assert.match(activate, /account\?\.role !== "customer"[\s\S]+box\.revision !== current\.revision[\s\S]+updateUserById/);
  assert.match(activate, /rememberCustomerPin[\s\S]+signInWithCustomerPin/);
});
