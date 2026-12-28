import "server-only";

import { createHmac, randomInt } from "node:crypto";
import { createTransport } from "nodemailer";
import { powerSemiAuthDomain } from "@/lib/auth/powersemi-credentials";

export const customerEmailChallengeCookie = "sen-email-code-challenge";

export function normalizeSignInEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)
    && !email.endsWith(powerSemiAuthDomain) ? email : null;
}

export function newCustomerEmailCode() {
  return randomInt(10_000).toString().padStart(4, "0");
}

export function customerEmailCodeHash(challenge: string, code: string) {
  const key = process.env.SEN_CUSTOMER_EMAIL_CODE_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error("Customer email sign-in key is missing.");
  return createHmac("sha256", Buffer.from(key, "hex")).update(challenge).update(":").update(code).digest("hex");
}

export function customerMailer() {
  const from = process.env.SEN_CUSTOMER_EMAIL_FROM;
  const host = process.env.SEN_CUSTOMER_EMAIL_SMTP_HOST;
  const port = Number(process.env.SEN_CUSTOMER_EMAIL_SMTP_PORT ?? 587);
  const user = process.env.SEN_CUSTOMER_EMAIL_SMTP_USER;
  const pass = process.env.SEN_CUSTOMER_EMAIL_SMTP_PASSWORD;
  if (!host || !from || Boolean(user) !== Boolean(pass) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Customer email transport is not configured.");
  }
  const local = process.env.NODE_ENV !== "production" && host === "127.0.0.1";
  const transport = createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465 && !local,
    auth: user && pass ? { user, pass } : undefined,
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 10_000,
  });
  return { transport, from };
}

export async function sendCustomerEmailCode(email: string, code: string, purpose: "otp" | "setup" | "reminder" = "otp") {
  const { transport, from } = customerMailer();
  await transport.sendMail({
    from, to: { name: "", address: email }, subject: purpose === "otp" ? "Your SEN sign-in code" : "Your SEN sign-in PIN",
    text: purpose === "reminder"
      ? `Your current SEN PIN is ${code}. Sign in at https://www.sen.com.bd/login. Keep this PIN private. If you did not request this reminder, contact SEN.`
      : purpose === "setup"
      ? `Your SEN PIN is ${code}. Enter it on the sign-in page within 5 minutes to activate it. Then use the same PIN each time you sign in. Never share it. If you did not request this, ignore this email.`
      : `Your sign-in code is ${code}. It expires in 5 minutes.\n\nIf you did not request it, you can ignore this email.`,
  });
}
