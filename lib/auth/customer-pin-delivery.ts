import "server-only";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type PinMailbox = {
  id: string | null;
  revision: string;
  phone: string | null;
  verified: boolean;
  hasPassword: boolean;
  knownPin: boolean;
  active: boolean;
  sealed: string | null;
};

export async function pinMailbox(email: string): Promise<PinMailbox> {
  const { data, error } = await createSupabaseAdminClient().rpc("customer_pin_mailbox", { requested_email: email });
  if (error || !data || data.blocked || typeof data.revision !== "string") throw new Error("Email sign-in unavailable.");
  return data;
}

// The delivery copy is only for sending mail. Sign-in always uses Auth or a verified challenge.
function deliveryKey() {
  const root = process.env.SEN_CUSTOMER_PIN_KEY ?? "";
  const salt = process.env.SEN_CUSTOMER_EMAIL_CODE_KEY ?? "";
  if (![root, salt].every(value => /^[0-9a-f]{64}$/i.test(value))) throw new Error("PIN delivery is unavailable.");
  return Buffer.from(hkdfSync("sha256", Buffer.from(root, "hex"), Buffer.from(salt, "hex"), "SEN/pin-delivery/v1", 32));
}

function binding(email: string, box: PinMailbox, active: boolean) {
  return Buffer.from(JSON.stringify([email, box.id, box.revision, active]));
}

const nonceLength = 12;
const tagLength = 16;

export function deliveryPinLength(box: PinMailbox) {
  if (!box.sealed) return undefined;
  const digits = Buffer.byteLength(box.sealed, "base64url") - nonceLength - tagLength;
  if (digits < 4 || digits > 6) throw new Error("Invalid PIN delivery record.");
  return digits;
}

export function readDeliveryPin(email: string, box: PinMailbox) {
  if (!box.sealed) return null;
  const bytes = Buffer.from(box.sealed, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", deliveryKey(), bytes.subarray(0, nonceLength));
  cipher.setAAD(binding(email, box, box.active));
  cipher.setAuthTag(bytes.subarray(nonceLength, nonceLength + tagLength));
  const pin = Buffer.concat([cipher.update(bytes.subarray(nonceLength + tagLength)), cipher.final()]).toString();
  if (!/^[0-9]{4,6}$/.test(pin)) throw new Error("Invalid PIN delivery data.");
  return pin;
}

export async function saveDeliveryPin(email: string, box: PinMailbox, pin: string, active: boolean) {
  if (!/^[0-9]{4,6}$/.test(pin)) throw new Error("Invalid PIN.");
  const iv = randomBytes(nonceLength);
  const cipher = createCipheriv("aes-256-gcm", deliveryKey(), iv);
  cipher.setAAD(binding(email, box, active));
  const payload = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), payload]).toString("base64url");
  const { data, error } = await createSupabaseAdminClient().rpc("save_customer_pin_delivery", {
    requested_email: email, expected_revision: box.revision, sealed, activate: active,
  });
  if (error || !data) throw new Error("Unable to save PIN delivery data.");
}

export async function rememberCustomerPin(userId: string, email: string, pin: string) {
  const box = await pinMailbox(email);
  if (box.id !== userId || !box.verified || !box.hasPassword) throw new Error("Account changed.");
  await saveDeliveryPin(email, box, pin, true);
}

export async function claimReminder(email: string, box: PinMailbox) {
  if (!box.active || !box.verified || !box.sealed) return false;
  const { data, error } = await createSupabaseAdminClient().rpc("claim_customer_pin_reminder", {
    requested_email: email, expected_revision: box.revision,
  });
  if (error) throw new Error("Unable to request PIN reminder.");
  return data === true;
}
