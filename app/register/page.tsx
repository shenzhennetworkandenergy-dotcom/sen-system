import Link from "next/link";
import { redirectAuthenticatedUser } from "@/lib/auth/session";
import { RegistrationForm } from "./RegistrationForm";

export default async function RegisterPage() {
  await redirectAuthenticatedUser();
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
