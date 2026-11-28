"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { normalizeAccountPhone } from "@/lib/auth/customer-phone";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type RegistrationState = {
  error?: string;
  phoneToVerify?: string;
};

function finishRegistration(): never {
  revalidatePath("/", "layout");
  revalidatePath("/account", "layout");
  redirect("/account");
}

export async function registerWithEmail(formData: FormData) {
  if (customerPhoneAuthEnabled()) redirect("/register");
  const supabase = await createSupabaseServerClient();
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const metadata = {
    full_name: formData.get("full_name"),
    phone: formData.get("phone"),
    country: formData.get("country"),
    customer_type: formData.get("customer_type"),
    company_name: formData.get("company_name"),
  };
  const { error } = await supabase.auth.signUp({ email, password, options: { data: metadata } });
  if (error) redirect(`/register?error=${encodeURIComponent(error.message)}`);
  finishRegistration();
}

export async function registerAction(_previous: RegistrationState, formData: FormData): Promise<RegistrationState> {
  if (!customerPhoneAuthEnabled()) redirect("/register");
  const phone = normalizeAccountPhone(formData.get("phone"));
  if (!phone) return { error: "সঠিক মোবাইল নম্বর লিখুন।" };

  const fullName = String(formData.get("full_name") ?? "").trim();
  if (!fullName || fullName.length > 200) return { error: "আপনার পুরো নাম লিখুন।" };

  const password = String(formData.get("password") ?? "");
  if (!/^\d{6}$/.test(password)) return { error: "ছয় সংখ্যার পাসওয়ার্ড লিখুন।" };
  if (password === phone.slice(-6)) {
    return { error: "প্রস্তাবিত পাসওয়ার্ডটি ব্যবহার করুন অথবা অন্য ছয়টি সংখ্যা বেছে নিন।" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    phone,
    password,
    options: {
      data: {
        full_name: fullName,
        phone,
        country: "Bangladesh",
        customer_type: "individual",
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
  if (data.session) finishRegistration();
  return { phoneToVerify: phone };
}

export async function verifyRegistrationAction(_previous: RegistrationState, formData: FormData): Promise<RegistrationState> {
  if (!customerPhoneAuthEnabled()) redirect("/register");
  const phone = normalizeAccountPhone(formData.get("phone"));
  if (!phone) return { error: "সঠিক মোবাইল নম্বর দিয়ে আবার শুরু করুন।" };
  const token = String(formData.get("token") ?? "").trim();
  if (!/^\d{6}$/.test(token)) return { error: "ফোনে পাঠানো ছয় সংখ্যার কোড লিখুন।" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ phone, token, type: "sms" });
  if (error) return { error: "কোডটি ভুল অথবা মেয়াদ শেষ হয়েছে। কোড দেখে আবার চেষ্টা করুন।" };
  return finishRegistration();
}
