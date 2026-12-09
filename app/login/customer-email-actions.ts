"use server";

import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit/log";
import {
  customerEmailChallengeCookie, customerEmailCodeHash, newCustomerEmailCode, normalizeSignInEmail, sendCustomerEmailCode,
} from "@/lib/auth/customer-email-code";
import { accountForLogin, createLoginClient, establishPortalSession } from "@/lib/auth/portal-session";
import { clientIpHash, rateLimit } from "@/lib/chatbot/security";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type SendEmailCodeState = { email?: string; sentAt?: number; error?: string };

export async function requestCustomerEmailCode(previous: SendEmailCodeState, form: FormData): Promise<SendEmailCodeState> {
  const email = normalizeSignInEmail(form.get("email"));
  if (!email) return { ...previous, error: "Enter a valid email address." };

  const ip = clientIpHash({ headers: await headers() });
  const wait = "Please wait a minute before requesting another code.";
  if (!rateLimit([`customer-email-code-send:${ip}`], 20, 900_000)) return { ...previous, error: "Too many requests. Try again in a few minutes." };
  try {
    const code = newCustomerEmailCode();
    const challenge = randomUUID();
    const db = createSupabaseAdminClient();
    const { data: issued, error } = await db.rpc("issue_customer_email_sign_in_code", {
      requested_email: email, requested_challenge: challenge, requested_hash: customerEmailCodeHash(challenge, code),
    });
    if (error) throw error;
    if (!issued) return { ...previous, error: wait };

    await sendCustomerEmailCode(email, code);
    (await cookies()).set(customerEmailChallengeCookie, challenge, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/login", maxAge: 300,
    });
    return { email, sentAt: Date.now() };
  } catch {
    return { ...previous, error: "We couldn't send a code. Please try again shortly." };
  }
}

export async function verifyCustomerEmailCode(next: string | null, _previous: string, form: FormData) {
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  const invalid = "This code is incorrect or expired. Check it or request a new code.";
  const jar = await cookies();
  const challenge = jar.get(customerEmailChallengeCookie)?.value;
  if (!/^[2-9A-HJ-NP-Z]{4}$/.test(code) || !challenge || !/^[a-f0-9-]{36}$/.test(challenge)) return invalid;

  const db = createSupabaseAdminClient();
  const { data: email, error } = await db.rpc("consume_customer_email_sign_in_code", {
    requested_challenge: challenge, requested_hash: customerEmailCodeHash(challenge, code),
  });
  if (error || typeof email !== "string") return invalid;
  jar.set(customerEmailChallengeCookie, "", { path: "/login", maxAge: 0 });

  // Exchange the verified mailbox for a Supabase session entirely on the server.
  const link = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error || !link.data.properties.hashed_token) return "Unable to sign in. Request a new code.";
  const auth = createLoginClient().auth;
  const { data: verified, error: authError } = await auth.verifyOtp({
    token_hash: link.data.properties.hashed_token, type: "email",
  });
  if (authError || !verified.user || !verified.session) return "Unable to sign in. Request a new code.";

  const account = await accountForLogin(verified.user.id);
  if (!account || !await establishPortalSession(auth, verified.session, account, "customer")) {
    await auth.signOut({ scope: "local" });
    return "Unable to sign in with this email.";
  }

  await writeAuditLog({ actorId: account.id, actorRole: "customer", action: "auth.login", module: "auth",
    entityType: "profile", entityId: account.id, targetProfileId: account.id, description: "User signed in.",
    metadata: { account_role: account.role, portal: "customer", method: "email_code" } });

  revalidatePath("/", "layout");
  redirect(next === "/cart" ? next : safeEpsProductResume(next) ?? "/account");
}
