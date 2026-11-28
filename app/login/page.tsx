import Link from "next/link";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { getCurrentProfile, redirectAuthenticatedUser } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { loginAction } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string; method?: string }>;
}) {
  const params = await searchParams;
  const next = safeEpsProductResume(params.next);
  const phoneEnabled = customerPhoneAuthEnabled();
  const usePhone = phoneEnabled && params.method !== "email";
  const alternateMethod = new URLSearchParams(next ? { next } : {});
  alternateMethod.set("method", usePhone ? "email" : "phone");
  if (next) {
    const { user, profile } = await getCurrentProfile();
    if (user && profile?.status === "active" && !profile.archived_at && ["admin", "customer"].includes(profile.role)) redirect(next);
  }
  await redirectAuthenticatedUser();

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="text-3xl font-bold">{usePhone ? "লগইন" : "Login"}</h1>
      {params.error ? (
        <div role="alert" className="mt-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900">
          {params.error}
        </div>
      ) : null}
      {params.message ? (
        <div role="status" className="mt-6 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
          {params.message}
        </div>
      ) : null}
      <form action={loginAction} className="mt-8 grid gap-4">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <label className="font-semibold">
          {usePhone ? "ফোন নম্বর" : "Email"}
          <input
            name={usePhone ? "phone" : "email"}
            type={usePhone ? "tel" : "email"}
            autoComplete="username"
            placeholder={usePhone ? "01XXXXXXXXX" : undefined}
            required
            className="mt-1 w-full rounded-lg border p-3 font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </label>
        <label className="font-semibold">
          {usePhone ? "পাসওয়ার্ড" : "Password"}
          <input name="password" type="password" autoComplete="current-password" inputMode={usePhone ? "numeric" : undefined} required className="mt-1 w-full rounded-lg border p-3 font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
        </label>
        <button className="rounded-lg bg-[var(--primary)] px-4 py-3 font-bold text-[var(--primary-foreground)] transition hover:-translate-y-0.5 hover:shadow-lg">
          {usePhone ? "লগইন করুন" : "Login"}
        </button>
      </form>
      <p className="mt-4 text-sm">
        {phoneEnabled ? (
          <>
            <Link href={`/login?${alternateMethod}`}>
              {usePhone ? "ইমেইল দিয়ে লগইন" : "Sign in with phone"}
            </Link>
            {" · "}
          </>
        ) : null}
        <Link href="/forgot-password">Forgot password?</Link>
        {" · "}
        <Link href="/register">{usePhone ? "অ্যাকাউন্ট তৈরি" : "Create account"}</Link>
      </p>
    </main>
  );
}
