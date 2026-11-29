import Link from "next/link";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { lastCustomerLoginMethod } from "@/lib/auth/customer-login-method";
import { customerPinEnabled } from "@/lib/auth/customer-pin";
import { redirectAuthenticatedUser } from "@/lib/auth/session";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { accountDeletionPath } from "@/lib/auth/account-deletion";
import { loginAction } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string; method?: string }>;
}) {
  const params = await searchParams;
  const accountDeletion = params.next === accountDeletionPath;
  const next = accountDeletion ? accountDeletionPath : safeEpsProductResume(params.next);
  const phoneEnabled = customerPhoneAuthEnabled();
  const requestedMethod = params.method === "email" || params.method === "phone" || params.method === "username" ? params.method : null;
  const powerSemiOrder = next?.startsWith("/checkout/powersemi?");
  const remembered = await lastCustomerLoginMethod();
  const method = requestedMethod ?? (powerSemiOrder || accountDeletion ? "username" : remembered ?? (phoneEnabled ? "phone" : "email"));
  const useUsername = method === "username";
  const usePhone = phoneEnabled && method === "phone";
  const bangla = usePhone || useUsername;
  const pinEnabled = customerPinEnabled();
  const loginHref = (method: string) => `/login?${new URLSearchParams(next ? { method, next } : { method })}`;
  const registerQuery = new URLSearchParams(next ? { next } : {});
  if (useUsername) registerQuery.set("source", "powersemi");
  const registerHref = registerQuery.size ? `/register?${registerQuery}` : "/register";
  await redirectAuthenticatedUser(next);

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="text-3xl font-bold">{bangla ? "লগইন" : "Login"}</h1>
      {next ? <p className="mt-2 text-sm text-[var(--muted-text)]">{accountDeletion
        ? (bangla ? "অ্যাকাউন্ট মুছে ফেলার অনুরোধ করতে লগইন করুন।" : "Sign in to request account deletion.")
        : "লগইন করলে বেছে রাখা পণ্য ও পরিমাণ দিয়ে অর্ডার এগোবে।"}</p> : null}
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
          {useUsername ? "ইউজারনেম" : usePhone ? "ফোন নম্বর" : "Email"}
          <input
            name={useUsername ? "username" : usePhone ? "phone" : "email"}
            type={useUsername ? "text" : usePhone ? "tel" : "email"}
            autoCapitalize="none"
            autoComplete="username"
            placeholder={usePhone ? "01XXXXXXXXX" : undefined}
            required
            className="mt-1 w-full rounded-lg border p-3 font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </label>
        <label className="font-semibold">
          {bangla ? "পাসওয়ার্ড" : "Password"}
          <input name="password" type="password" autoComplete="current-password" inputMode={usePhone || (useUsername && pinEnabled) ? "numeric" : undefined} aria-describedby={pinEnabled ? "customer-pin-login-help" : undefined} required className="mt-1 w-full rounded-lg border p-3 font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
        </label>
        {pinEnabled ? <p id="customer-pin-login-help" className="-mt-2 text-sm text-[var(--muted-text)]">{bangla ? "নতুন কাস্টমার PIN ৪ থেকে ৬ সংখ্যার।" : "New customer PINs use 4–6 digits."}</p> : null}
        <button className="rounded-lg bg-[var(--primary)] px-4 py-3 font-bold text-[var(--primary-foreground)] transition hover:-translate-y-0.5 hover:shadow-lg">
          {bangla ? "লগইন করুন" : "Login"}
        </button>
      </form>
      {useUsername ? (
        <div className="mt-4 grid gap-2 text-sm">
          <p>পাসওয়ার্ড ভুলে গেলে SEN-এর সাথে যোগাযোগ করুন।</p>
          <Link href={loginHref("email")}>বিদ্যমান SEN অ্যাকাউন্ট দিয়ে লগইন</Link>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {phoneEnabled ? <Link href={loginHref(usePhone ? "email" : "phone")}>{usePhone ? "ইমেইল দিয়ে লগইন" : "Sign in with phone"}</Link> : null}
          <Link href={loginHref("username")}>PowerSemi ইউজারনেম দিয়ে লগইন</Link>
          <Link href="/forgot-password">Forgot password?</Link>
        </div>
      )}
      {!accountDeletion ? <Link href={registerHref} className="mt-5 block rounded-lg border px-4 py-3 text-center font-semibold">
        {bangla ? "নতুন অ্যাকাউন্ট তৈরি করুন" : "Create account"}
      </Link> : null}
    </main>
  );
}
