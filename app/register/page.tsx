import Link from "next/link";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { customerPinEnabled } from "@/lib/auth/customer-pin";
import { customerPinHelp, customerPinHelpBn, customerPinPattern } from "@/lib/auth/customer-pin-format";
import { powerSemiPasswordHint, powerSemiUsernamePattern } from "@/lib/auth/powersemi-credentials";
import { redirectAuthenticatedUser } from "@/lib/auth/session";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { registerPowerSemiAccount, registerWithEmail } from "./actions";
import { RegistrationForm } from "./RegistrationForm";

const field = "mt-1 w-full rounded border p-3";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string; source?: string }> }) {
  const params = await searchParams;
  const next = safeEpsProductResume(params.next);
  const pinEnabled = customerPinEnabled();
  const pinInput = pinEnabled ? { inputMode: "numeric" as const, minLength: 4, maxLength: 6, pattern: customerPinPattern } : {};
  await redirectAuthenticatedUser(next);
  const loginQuery = new URLSearchParams(next ? { next } : {});
  if (params.source === "powersemi" || next?.startsWith("/checkout/powersemi?")) {
    loginQuery.set("method", "username");
    return (
      <main className="mx-auto max-w-md px-6 py-16">
        <h1 className="text-3xl font-bold">PowerSemi অ্যাকাউন্ট তৈরি</h1>
        {next ? <p className="mt-2 text-sm text-[var(--muted-text)]">অ্যাকাউন্ট তৈরি করে বেছে রাখা অর্ডারটি চালিয়ে যান।</p> : null}
        <Link href={`/login?${loginQuery}`} className="mt-4 inline-block font-semibold text-[var(--primary)]">অ্যাকাউন্ট আছে? লগইন করুন</Link>
        {params.error ? <p role="alert" className="mt-4 text-sm text-red-800">{params.error}</p> : null}
        <form action={registerPowerSemiAccount} className="mt-8 grid gap-4">
          {next ? <input type="hidden" name="next" value={next} /> : null}
          <label>পুরো নাম<input name="full_name" autoComplete="name" maxLength={200} required className={field} /></label>
          <label>
            ইউজারনেম
            <input name="username" autoComplete="username" autoCapitalize="none" pattern={powerSemiUsernamePattern} maxLength={32} required className={field} aria-describedby="username-help" />
          </label>
          <p id="username-help" className="-mt-3 text-sm text-[var(--muted-text)]">৩ থেকে ৩২ অক্ষর। ইংরেজি অক্ষর দিয়ে শুরু করুন। সংখ্যা, হাইফেন ও আন্ডারস্কোর ব্যবহার করতে পারবেন।</p>
          <label>
            {pinEnabled ? "PIN" : "পাসওয়ার্ড"}
            <input name="password" type="password" autoComplete="new-password" {...(pinEnabled ? pinInput : { minLength: 12, maxLength: 72 })} required className={field} aria-describedby="password-help" />
          </label>
          <p id="password-help" className="-mt-3 text-sm text-[var(--muted-text)]">{pinEnabled ? customerPinHelpBn : powerSemiPasswordHint}</p>
          <button className="rounded bg-[var(--primary)] px-4 py-3 font-semibold text-[var(--primary-foreground)]">অ্যাকাউন্ট তৈরি করুন</button>
        </form>
      </main>
    );
  }
  const loginHref = `/login${loginQuery.size ? `?${loginQuery}` : ""}`;
  if (!customerPhoneAuthEnabled()) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-3xl font-bold">Create account</h1>
        <p className="mt-2 text-[var(--muted-text)]">{next ? "Create a SEN account to continue your order." : "Register as an individual or company customer."}</p>
        <Link href={loginHref} className="mt-4 inline-block font-semibold text-[var(--primary)]">Already have an account? Sign in</Link>
        {params.error ? <p role="alert" className="mt-4 text-sm text-red-800">{params.error}</p> : null}
        <form action={registerWithEmail} className="mt-8 grid gap-4 md:grid-cols-2">
          {next ? <input type="hidden" name="next" value={next} /> : null}
          <label>Full name<input name="full_name" autoComplete="name" required className={field} /></label>
          <label>Email<input name="email" type="email" autoComplete="email" required className={field} /></label>
          <label>
            {pinEnabled ? "PIN" : "Password"}
            <input name="password" type="password" autoComplete="new-password" {...pinInput} required className={field} />
            {pinEnabled ? <span className="mt-1 block text-sm text-[var(--muted-text)]">{customerPinHelp}</span> : null}
          </label>
          <label>Phone<input name="phone" type="tel" autoComplete="tel" className={field} /></label>
          <label>
            Country
            <select name="country" defaultValue="Bangladesh" className={field}>
              <option>Bangladesh</option>
              <option>China</option>
              <option>United States</option>
              <option>United Arab Emirates</option>
              <option>India</option>
            </select>
          </label>
          <label>
            Customer type
            <select name="customer_type" defaultValue="individual" className={field}>
              <option value="individual">Individual</option>
              <option value="company">Company</option>
            </select>
          </label>
          <label className="md:col-span-2">Company name<input name="company_name" className={field} /></label>
          <button className="rounded bg-[var(--primary)] px-4 py-3 text-[var(--primary-foreground)] md:col-span-2">Create account</button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="text-3xl font-bold">অ্যাকাউন্ট তৈরি</h1>
      {next ? <p className="mt-2 text-sm text-[var(--muted-text)]">অ্যাকাউন্ট তৈরি করে বেছে রাখা অর্ডারটি চালিয়ে যান।</p> : null}
      <Link href={loginHref} className="mt-4 inline-block font-semibold text-[var(--primary)]">অ্যাকাউন্ট আছে? লগইন করুন</Link>
      <RegistrationForm next={next} pinEnabled={pinEnabled} />
    </main>
  );
}
