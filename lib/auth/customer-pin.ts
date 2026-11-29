import "server-only";

import { createHmac, randomInt } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { matchesPhoneEnding } from "./customer-pin-format";
import { normalizeAccountPhone } from "./customer-phone";

function pinKey() {
  const key = process.env.SEN_CUSTOMER_PIN_KEY;
  return key && /^[0-9a-f]{64}$/i.test(key) ? Buffer.from(key, "hex") : null;
}

export function customerPinEnabled() {
  return Boolean(pinKey());
}

export function customerPinIdentity(identity: { email?: string | null; phone?: string | null }) {
  const email = identity.email?.trim().toLowerCase();
  if (email) return `email:${email}`;
  const phone = normalizeAccountPhone(identity.phone);
  return phone ? `phone:${phone}` : null;
}

function pinDigest(...parts: string[]) {
  const key = pinKey();
  if (!key) throw new Error("Customer PIN login is unavailable.");
  return createHmac("sha256", key).update(JSON.stringify(parts)).digest();
}

export function customerPinPassword(identity: string, pin: string) {
  return `Aa1!${pinDigest("customer-pin-password", identity, pin).toString("base64url")}`;
}

export function generateCustomerPin(phone: string | null) {
  let pin: string;
  do {
    pin = String(randomInt(1_000_000)).padStart(6, "0");
  } while (matchesPhoneEnding(pin, phone));
  return pin;
}

export async function findCustomerPinLogin(identity: { email?: string; phone?: string }) {
  const { data, error } = await createSupabaseAdminClient().rpc("customer_pin_login_identity", {
    requested_email: identity.email ?? null,
    requested_phone: identity.phone ?? null,
  });
  return !error && typeof data === "string" ? data : null;
}

export async function allowCustomerPinAttempt(identity: string, network: string) {
  const { data, error } = await createSupabaseAdminClient().rpc("claim_customer_pin_login", {
    requested_account: pinDigest("customer-pin-account", identity).toString("hex"),
    requested_network: pinDigest("customer-pin-network", network).toString("hex"),
  });
  return !error && data === true;
}

export async function clearCustomerPinAttempts(identity: string) {
  await createSupabaseAdminClient().rpc("clear_customer_pin_login_limit", {
    requested_account: pinDigest("customer-pin-account", identity).toString("hex"),
  });
}
