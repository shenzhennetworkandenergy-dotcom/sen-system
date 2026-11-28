import Link from "next/link";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { redirectAuthenticatedUser } from "@/lib/auth/session";
import { registerWithEmail } from "./actions";
import { RegistrationForm } from "./RegistrationForm";

const field = "mt-1 w-full rounded border p-3";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await redirectAuthenticatedUser();
  if (!customerPhoneAuthEnabled()) {
    const { error } = await searchParams;
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-3xl font-bold">Create account</h1>
        <p className="mt-2 text-[var(--muted-text)]">Register as an individual or company customer.</p>
        {error ? <p role="alert" className="mt-4 text-sm text-red-800">{error}</p> : null}
        <form action={registerWithEmail} className="mt-8 grid gap-4 md:grid-cols-2">
          <label>Full name<input name="full_name" required className={field} /></label>
          <label>Email<input name="email" type="email" required className={field} /></label>
          <label>Password<input name="password" type="password" required className={field} /></label>
          <label>Phone<input name="phone" className={field} /></label>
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
      <RegistrationForm />
      <Link href="/login?method=phone" className="mt-5 inline-block text-sm font-semibold text-[var(--primary)]">
        অ্যাকাউন্ট আছে? লগইন করুন
      </Link>
    </main>
  );
}
