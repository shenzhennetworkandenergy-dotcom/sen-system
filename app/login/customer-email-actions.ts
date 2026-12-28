"use server";

import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit/log";
import {
  customerEmailChallengeCookie, customerEmailCodeHash, newCustomerEmailCode, normalizeSignInEmail, sendCustomerEmailCode,
} from "@/lib/auth/customer-email-code";
import { allowCustomerPinAttempt, clearCustomerPinAttempts, customerPinEnabled, customerPinIdentity, customerPinPassword, findCustomerPinLogin, generateCustomerPin } from "@/lib/auth/customer-pin";
import { normalizeCustomerPin } from "@/lib/auth/customer-pin-format";
import { accountForLogin, createLoginClient, establishPortalSession } from "@/lib/auth/portal-session";
import { accountPortals, isAccountPortal } from "@/lib/auth/portals";
import { claimReminder, deliveryPinLength, pinMailbox, readDeliveryPin, rememberCustomerPin, saveDeliveryPin } from "@/lib/auth/customer-pin-delivery";
import { clientIpHash, rateLimit } from "@/lib/chatbot/security";
import { dashboardPathForRole, type AccountRole } from "@/lib/constants/routes";
import { orderIdFromPath } from "@/lib/whatsapp/cart-link";
import { orderLoginCustomer } from "@/lib/whatsapp/cart-link-server";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { brandRequest, hasPanelLogin } from "@/lib/attara/access";
import { readAttaraIntent } from "@/lib/attara/order";

export type EmailSignInState = {
  email?: string; digits?: number; sentAt?: number; error?: string;
} & (
  | { step: "password"; staffRole: AccountRole | "attara" }
  | { step?: "pin" | "setup" | "code" }
);

async function staffRoleForEmail(db: ReturnType<typeof createSupabaseAdminClient>, email: string) {
  const { data, error } = await db.rpc("staff_role_for_sign_in_email", { requested_email: email });
  if (error) throw error;
  return data === "admin" || data === "employee" ? data : null;
}

async function clearCodeChallenge() {
  (await cookies()).set(customerEmailChallengeCookie, "", { path: "/login", maxAge: 0 });
}

async function finishPublicSignIn(
  account: { id: string; role: AccountRole },
  portal: AccountRole,
  method: "email_code" | "password" | "customer_pin",
  next: string | null,
): Promise<never> {
  await writeAuditLog({ actorId: account.id, actorRole: portal, action: "auth.login", module: "auth",
    entityType: "profile", entityId: account.id, targetProfileId: account.id, description: "User signed in.",
    metadata: { account_role: account.role, portal, method } });
  revalidatePath("/", "layout");
  const destination = portal === "customer" && (next === "/cart" || orderIdFromPath(next) ? next : safeEpsProductResume(next));
  redirect(destination || dashboardPathForRole(portal));
}

const setupCookie = "sen-pin-setup";
const unavailable = "We couldn't start sign-in. Check your email or try again shortly.";
const waitToSend = "Please wait a minute before requesting another email.";
const tooMany = "Too many requests. Try again in a few minutes.";

async function sendChallenge(email: string, code: string, setup?: Awaited<ReturnType<typeof pinMailbox>>) {
  const challenge = randomUUID();
  const cookie = setup ? setupCookie : customerEmailChallengeCookie;
  const { data: issued, error } = await createSupabaseAdminClient().rpc("issue_customer_email_sign_in_code", {
    requested_email: email, requested_challenge: challenge,
    requested_hash: customerEmailCodeHash(setup ? "setup:" + challenge : challenge, code),
  });
  if (error) throw error;
  if (!issued) return false;
  if (setup) {
    await saveDeliveryPin(email, setup, code, false);
  }
  await sendCustomerEmailCode(email, code, setup ? "setup" : "otp");
  (await cookies()).set(cookie, challenge, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/login", maxAge: 300,
  });
  return true;
}

async function allowEmailRequest(kind: "lookup" | "delivery") {
  const ip = clientIpHash({ headers: await headers() });
  // Checking an address never consumes the shared OTP and reminder delivery budget.
  return rateLimit([`sign-in-email:${kind}:${ip}`], 20, 900_000);
}

// This purchase uses a one-time email challenge even for customers with a saved PIN.
// Keep staff sign-in separate and never enroll, disclose or change a PIN here.
export async function startAttaraSignIn(id: string, _previous: EmailSignInState, form: FormData): Promise<EmailSignInState> {
  const email = normalizeSignInEmail(form.get("email"));
  if (!email) return { error: "Enter a valid email address." };
  if (!await readAttaraIntent(id)) return { error: "Checkout expired. Choose your fragrance again." };
  if (!await allowEmailRequest("lookup")) return { error: tooMany };
  const retry = form.get("retry") === "yes";
  const failure = (error: string): EmailSignInState => retry ? { email, step: "code", error } : { error };
  try {
    if (await staffRoleForEmail(createSupabaseAdminClient(), email)) {
      await clearCodeChallenge();
      return { error: "Use a customer email to order." };
    }
    if (!await allowEmailRequest("delivery")) return failure(tooMany);
    if (!await sendChallenge(email, newCustomerEmailCode())) return failure(waitToSend);
    return { email, step: "code", sentAt: Date.now() };
  } catch {
    return failure(unavailable);
  }
}

export async function startEmailSignIn(previous: EmailSignInState, form: FormData): Promise<EmailSignInState> {
  const email = normalizeSignInEmail(form.get("email"));
  if (!email) return { error: "Enter a valid email address." };
  const retry = form.get("retry") === "yes";
  // All decisions are based on the current account, never on a submitted role or prior state.
  const failure = (error: string): EmailSignInState => retry
    ? { email, step: previous.step === "setup" ? "setup" : previous.step === "code" ? "code" : "pin", error }
    : { error };
  if (!await allowEmailRequest("lookup")) return failure(tooMany);
  try {
    const db = createSupabaseAdminClient();
    const staffRole = await staffRoleForEmail(db, email);
    const brand = await brandRequest();
    if (brand && form.get("customer") !== "yes" && !retry && await hasPanelLogin(email, staffRole)) {
      await clearCodeChallenge();
      return { email, step: "password", staffRole: "attara" };
    }
    if (staffRole) {
      await clearCodeChallenge();
      return { email, step: "password", staffRole: brand ? "customer" : staffRole };
    }
    if (!customerPinEnabled()) {
      if (!await allowEmailRequest("delivery")) return failure(tooMany);
      if (!await sendChallenge(email, newCustomerEmailCode())) return failure(waitToSend);
      return { email, step: "code", sentAt: Date.now() };
    }
    const box = await pinMailbox(email);
    if (box.active) {
      const digits = deliveryPinLength(box);
      if (!retry) return { email, step: "pin", digits };
      if (!await allowEmailRequest("delivery")) return { ...failure(tooMany), digits };
      if (!await claimReminder(email, box)) return { ...failure(waitToSend), digits };
      const pin = readDeliveryPin(email, box);
      if (!pin) throw new Error("No saved PIN.");
      await sendCustomerEmailCode(email, pin, "reminder");
      return { email, step: "pin", digits, sentAt: Date.now() };
    }
    // An older credential still works. Only replace it on explicit recovery and mailbox verification.
    if (box.verified && box.hasPassword && box.knownPin && !retry) return { email, step: "pin" };
    if (!await allowEmailRequest("delivery")) return failure(tooMany);
    const code = readDeliveryPin(email, box) ?? generateCustomerPin(box.phone);
    if (!await sendChallenge(email, code, box)) {
      if (box.sealed && (await cookies()).has(setupCookie)) return { email, step: "setup", error: waitToSend };
      return failure(waitToSend);
    }
    return { email, step: "setup", sentAt: Date.now() };
  } catch {
    return failure(unavailable);
  }
}

export async function startOrderSignIn(next: string, previous: EmailSignInState): Promise<EmailSignInState> {
  const id = orderIdFromPath(next);
  if (!id || !await allowEmailRequest("delivery")) return { error: "Please try your order link again later." };
  try {
    const customer = await orderLoginCustomer(id);
    if (!customer || await staffRoleForEmail(createSupabaseAdminClient(), customer.email)) {
      return { error: "This order link is unavailable. Check My Orders or ask SEN for a new link." };
    }
    if (await sendChallenge(customer.email, newCustomerEmailCode())) return { sentAt: Date.now() };
    return { sentAt: previous.sentAt, error: waitToSend };
  } catch {
    return { sentAt: previous.sentAt, error: "Unable to send a code for this order." };
  }
}

export async function signInStaffFromEmail(emailInput: string, next: string | null, _previous: string, form: FormData) {
  const email = normalizeSignInEmail(emailInput);
  const password = form.get("password");
  const invalid = "Unable to sign in. Check your email and password.";
  if (!email || typeof password !== "string" || !password || password.length > 4096) return invalid;
  // The store's staff password form is only for shopping. Panel logins have a separate session.
  if (await brandRequest() && form.get("portal") !== "customer") return invalid;

  const ip = clientIpHash({ headers: await headers() });
  if (!rateLimit([`staff-email-login:${ip}`], 18, 300_000)) return "Too many attempts. Please try again shortly.";
  const auth = createLoginClient().auth;
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) return invalid;

  const account = await accountForLogin(data.user.id);
  // The email step only decides which choices to display. Recheck the signed-in profile.
  const portal = form.get("portal");
  if (!account || account.role === "customer" || !isAccountPortal(portal) ||
      !accountPortals(account.role).includes(portal) ||
      !await establishPortalSession(auth, data.session, account, portal)) {
    await auth.signOut({ scope: "local" });
    return invalid;
  }

  await clearCodeChallenge();
  return finishPublicSignIn(account, portal, "password", next);
}

export async function signInWithCustomerPin(next: string | null, _previous: string, form: FormData) {
  const email = normalizeSignInEmail(form.get("email"));
  const pin = normalizeCustomerPin(form.get("pin"));
  const invalid = "Unable to sign in. Check your email and customer PIN.";
  if (!customerPinEnabled() || !email || !pin) return invalid;

  const ip = clientIpHash({ headers: await headers() });
  const identity = await findCustomerPinLogin({ email });
  const attempt = identity ?? customerPinIdentity({ email });
  if (!attempt || !await allowCustomerPinAttempt(attempt, ip)) {
    return "Too many attempts. Please wait before trying your PIN again.";
  }
  if (!identity) return invalid;
  const box = await pinMailbox(email).catch(() => null);

  const auth = createLoginClient().auth;
  const { data, error } = await auth.signInWithPassword({ email, password: customerPinPassword(identity, pin) });
  if (error || !data.session || !data.user) return invalid;
  const account = await accountForLogin(data.user.id);
  if (!account || account.role !== "customer" || !await establishPortalSession(auth, data.session, account, "customer")) {
    await auth.signOut({ scope: "local" });
    return invalid;
  }

  // A successful legacy sign-in supplies the original PIN without ever reading an Auth password.
  if (box?.verified && !box.active && box.id === account.id) {
    await saveDeliveryPin(email, box, pin, true).catch(() => {
      console.warn("PIN reminder enrollment deferred.");
    });
  }
  await clearCustomerPinAttempts(identity);
  await clearCodeChallenge();
  return finishPublicSignIn(account, "customer", "customer_pin", next);
}

export async function verifyCustomerEmailCode(next: string | null, _previous: string, form: FormData) {
  const code = form.get("code");
  const invalid = "This code is incorrect or expired. Check it or request a new code.";
  const challenge = (await cookies()).get(customerEmailChallengeCookie)?.value;
  if (typeof code !== "string" || !/^[0-9]{4}$/.test(code) || !challenge || !/^[a-f0-9-]{36}$/.test(challenge)) return invalid;

  const db = createSupabaseAdminClient();
  const { data: email, error } = await db.rpc("consume_customer_email_sign_in_code", {
    requested_challenge: challenge, requested_hash: customerEmailCodeHash(challenge, code),
  });
  if (error || typeof email !== "string") return invalid;
  await clearCodeChallenge();

  const orderId = orderIdFromPath(next);
  const customer = orderId ? await orderLoginCustomer(orderId) : null;
  if (orderId && customer?.email !== email.toLowerCase()) return "Request a new code from your order link.";

  // A staff account may have gained its role after the code was sent.
  const { data: staffRole, error: roleError } = await db.rpc("staff_role_for_sign_in_email", { requested_email: email });
  if (roleError || staffRole) return "Start again with your email to sign in.";

  const link = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error || !link.data.properties.hashed_token) return "Unable to sign in. Request a new code.";
  const auth = createLoginClient().auth;
  const { data: verified, error: authError } = await auth.verifyOtp({
    token_hash: link.data.properties.hashed_token, type: "email",
  });
  if (authError || !verified.user || !verified.session) return "Unable to sign in. Request a new code.";

  const account = await accountForLogin(verified.user.id);
  if (!account || (customer && account.id !== customer.id) || account.role !== "customer" || !await establishPortalSession(auth, verified.session, account, "customer")) {
    await auth.signOut({ scope: "local" });
    return "Unable to sign in with this email.";
  }

  return finishPublicSignIn(account, "customer", "email_code", next);
}

// The setup challenge is distinct from an order OTP. A verified order must never rotate a customer PIN.
export async function activateCustomerPin(next: string | null, expectedEmail: string, _previous: string, form: FormData) {
  const code = normalizeCustomerPin(form.get("code"));
  const jar = await cookies();
  const challenge = jar.get(setupCookie)?.value;
  const invalid = "This PIN is incorrect or expired. Check it or request another email.";
  if (!customerPinEnabled() || !code || code.length !== 4 || !challenge || !/^[0-9a-f-]{36}$/.test(challenge)) return invalid;
  const db = createSupabaseAdminClient();
  const { data: email, error } = await db.rpc("consume_customer_email_sign_in_code", {
    requested_challenge: challenge, requested_hash: customerEmailCodeHash("setup:" + challenge, code),
  });
  if (error || typeof email !== "string" || email !== normalizeSignInEmail(expectedEmail)) return invalid;
  jar.set(setupCookie, "", { path: "/login", maxAge: 0 });
  const retry = "We couldn't activate your PIN. Start again with your email.";
  try {
    const box = await pinMailbox(email);
    if (box.active || readDeliveryPin(email, box) !== code) return invalid;
    const identity = customerPinIdentity({ email });
    if (!identity) return invalid;
    const password = customerPinPassword(identity, code);
    // Create a new account only after the owner has demonstrated access to the mailbox.
    if (!box.id) {
      const { data, error } = await db.auth.admin.createUser({
        email, email_confirm: true, password, user_metadata: { full_name: email.split("@")[0] },
      });
      if (error || !data.user) return retry;
      await rememberCustomerPin(data.user.id, email, code);
    } else {
      const account = await accountForLogin(box.id);
      if (account?.role !== "customer") return invalid;
      const current = await pinMailbox(email);
      if (box.id !== current.id || box.revision !== current.revision || box.sealed !== current.sealed) return invalid;
      const result = await db.auth.admin.updateUserById(box.id, {
        password, ...(!box.verified ? { email_confirm: true } : {}),
      });
      if (result.error) return retry;
      await rememberCustomerPin(box.id, email, code);
    }
    await clearCustomerPinAttempts(identity);
  } catch {
    return retry;
  }
  const login = new FormData();
  login.set("email", email);
  login.set("pin", code);
  return signInWithCustomerPin(next, "", login);
}
