"use server";

import {brandRequest,classifyCustomer} from "@/lib/attara/access";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { normalizeAccountPhone } from "@/lib/auth/customer-phone";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { rememberCustomerLoginMethod, type CustomerLoginMethod } from "@/lib/auth/customer-login-method";
import { customerPinEnabled, customerPinIdentity, customerPinPassword } from "@/lib/auth/customer-pin";
import { customerPinHelp, customerPinHelpBn, matchesPhoneEnding, normalizeCustomerPin } from "@/lib/auth/customer-pin-format";
import { normalizePowerSemiUsername, powerSemiAuthDomain, powerSemiFullName, powerSemiPasswordHint, validPowerSemiPassword } from "@/lib/auth/powersemi-credentials";
import { clientIpHash, rateLimit } from "@/lib/chatbot/security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";

function initialBilling(form: FormData) {
  const company = String(form.get("company_name") ?? "").trim();
  if (company.length > 200 || /[\r\n]/.test(company)) return null;
  return { company_name: company || null, customer_type: company ? "company" : "individual" };
}

export type RegistrationState = {
  error?: string;
  phoneToVerify?: string;
};

async function finishRegistration(next: string | null, method: CustomerLoginMethod): Promise<never> {
  await rememberCustomerLoginMethod(method);
  revalidatePath("/", "layout");
  revalidatePath("/account", "layout");
  redirect(next ?? "/account");
}

export async function registerPowerSemiAccount(formData: FormData) {
  const next = safeEpsProductResume(formData.get("next"));
  const query = new URLSearchParams({ source: "powersemi" });
  if (next) query.set("next", next);
  function fail(message: string): never {
    query.set("error", message);
    redirect(`/register?${query}`);
  }

  const name = powerSemiFullName(formData.get("full_name"));
  const username = normalizePowerSemiUsername(formData.get("username"));
  const password = String(formData.get("password") ?? "");
  const pinEnabled = customerPinEnabled();
  const pin = pinEnabled ? normalizeCustomerPin(password) : null;
  if (!name) return fail("আপনার পুরো নাম লিখুন।");
  if (!username) return fail("৩ থেকে ৩২ অক্ষরের একটি ইউজারনেম দিন। ইংরেজি অক্ষর দিয়ে শুরু করুন।");
  if (pinEnabled ? !pin : !validPowerSemiPassword(password)) fail(pinEnabled ? customerPinHelpBn : powerSemiPasswordHint);

  const ip = clientIpHash({ headers: await headers() });
  if (!rateLimit([`powersemi:register:${ip}`], 8, 600_000)) {
    fail("অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।");
  }

  const db = createSupabaseAdminClient();
  const existing = () => db.from("powersemi_customer_logins").select("profile_id").eq("username", username).maybeSingle();
  const lookup = await existing();
  if (lookup.error) fail("এখন অ্যাকাউন্ট তৈরি করা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।");
  if (lookup.data) fail("এই ইউজারনেমটি ব্যবহৃত হচ্ছে। অন্য একটি বেছে নিন।");

  const billing = initialBilling(formData);
  if (!billing) return fail("প্রতিষ্ঠানের নাম ২০০ অক্ষরের মধ্যে লিখুন।");
  const email = `${randomUUID()}${powerSemiAuthDomain}`;
  const identity = customerPinIdentity({ email });
  const authPassword = pin && identity ? customerPinPassword(identity, pin) : password;
  const { error } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    password: authPassword,
    user_metadata: { full_name: name, ...billing },
    app_metadata: { powersemi_username: username, powersemi_owner_name: name },
  });
  if (error) {
    if ((await existing()).data) fail("এই ইউজারনেমটি ব্যবহৃত হচ্ছে। অন্য একটি বেছে নিন।");
    console.error("PowerSemi account creation failed", { code: error.code, status: error.status });
    fail("অ্যাকাউন্ট তৈরি করা যায়নি। একটু পরে আবার চেষ্টা করুন।");
  }

  const supabase = await createSupabaseServerClient();
  const signIn = await supabase.auth.signInWithPassword({ email, password: authPassword });
  if (signIn.error || !signIn.data.session) {
    query.set("method", "username");
    query.set("message", "অ্যাকাউন্ট তৈরি হয়েছে। ইউজারনেম ও পাসওয়ার্ড দিয়ে লগইন করুন।");
    redirect(`/login?${query}`);
  }
  return finishRegistration(next, "username");
}

export async function registerWithEmail(formData: FormData) {
  const next = safeEpsProductResume(formData.get("next"));
  const query = new URLSearchParams(next ? { next } : {});
  if (customerPhoneAuthEnabled()) redirect(query.size ? `/register?${query}` : "/register");
  const supabase = await createSupabaseServerClient();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const billing = initialBilling(formData);
  if (!billing) {
    query.set("error","Enter a company name of up to 200 characters.");
    redirect(`/register?${query}`);
  }
  const metadata = {
    full_name: formData.get("full_name"),
    phone: formData.get("phone"),
    country: formData.get("country"),
    ...billing,
  };
  let authPassword = password;
  if (customerPinEnabled()) {
    const pin = normalizeCustomerPin(password);
    const identity = customerPinIdentity({ email });
    if (!pin || !identity || matchesPhoneEnding(pin, metadata.phone)) {
      query.set("error", !pin ? customerPinHelp : !identity ? "Enter your email address." : "Choose a PIN different from the end of your phone number.");
      redirect(`/register?${query}`);
    }
    authPassword = customerPinPassword(identity, pin);
  }
  const { data, error } = await supabase.auth.signUp({ email, password: authPassword, options: { data: metadata } });
  if (error) {
    query.set("error", error.message);
    redirect(`/register?${query}`);
  }
  if (data.user?.identities?.length && await brandRequest()) await classifyCustomer(data.user.id);
  if (data.session) return finishRegistration(next, "email");
  query.set("method", "email");
  query.set("message", "Check your email to verify your account, then sign in.");
  redirect(`/login?${query}`);
}

export async function registerAction(_previous: RegistrationState, formData: FormData): Promise<RegistrationState> {
  const next = safeEpsProductResume(formData.get("next"));
  if (!customerPhoneAuthEnabled()) redirect(next ? `/register?${new URLSearchParams({ next })}` : "/register");
  const phone = normalizeAccountPhone(formData.get("phone"));
  if (!phone) return { error: "সঠিক মোবাইল নম্বর লিখুন।" };

  const billing = initialBilling(formData);
  if (!billing) return { error: "প্রতিষ্ঠানের নাম ২০০ অক্ষরের মধ্যে লিখুন।" };
  const fullName = String(formData.get("full_name") ?? "").trim();
  if (!fullName || fullName.length > 200) return { error: "আপনার পুরো নাম লিখুন।" };

  const password = String(formData.get("password") ?? "");
  const pinEnabled = customerPinEnabled();
  const pin = pinEnabled ? normalizeCustomerPin(password) : /^\d{6}$/.test(password) ? password : null;
  if (!pin) return { error: pinEnabled ? customerPinHelpBn : "ছয় সংখ্যার পাসওয়ার্ড লিখুন।" };
  if (matchesPhoneEnding(pin, phone)) {
    return { error: "ফোন নম্বরের শেষের সংখ্যা থেকে আলাদা একটি PIN বেছে নিন।" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    phone,
    password: pinEnabled ? customerPinPassword(`phone:${phone}`, pin) : pin,
    options: {
      data: {
        full_name: fullName,
        phone,
        country: "Bangladesh",
        ...billing,
      },
    },
  });
  if (error) {
    if (error.code === "phone_provider_disabled") return { error: "ফোন দিয়ে অ্যাকাউন্ট তৈরি আপাতত চালু নেই।" };
    if (error.code === "user_already_exists" || error.code === "phone_exists") {
      return { error: "এই ফোন নম্বরে অ্যাকাউন্ট আছে। লগইন করুন।" };
    }
    return { error: "অ্যাকাউন্ট তৈরি করা যায়নি। একটু পরে আবার চেষ্টা করুন।" };
  }
  if (data.session) return finishRegistration(next, "phone");
  return { phoneToVerify: phone };
}

export async function verifyRegistrationAction(_previous: RegistrationState, formData: FormData): Promise<RegistrationState> {
  const next = safeEpsProductResume(formData.get("next"));
  if (!customerPhoneAuthEnabled()) redirect(next ? `/register?${new URLSearchParams({ next })}` : "/register");
  const phone = normalizeAccountPhone(formData.get("phone"));
  if (!phone) return { error: "সঠিক মোবাইল নম্বর দিয়ে আবার শুরু করুন।" };
  const token = String(formData.get("token") ?? "").trim();
  if (!/^\d{6}$/.test(token)) return { error: "ফোনে পাঠানো ছয় সংখ্যার কোড লিখুন।" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({ phone, token, type: "sms" });
  if (error || !data.session) return { error: "কোডটি ভুল অথবা মেয়াদ শেষ হয়েছে। কোড দেখে আবার চেষ্টা করুন।" };
  return finishRegistration(next, "phone");
}
