import type { Metadata } from "next";
import Link from "next/link";
import { accountDeletionLogin } from "@/lib/auth/account-deletion";
import { getCurrentProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requestAccountDeletion } from "./actions";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Delete your PowerSemi account",
  description: "Request deletion of your PowerSemi customer account and associated personal data on SEN.",
  alternates: { canonical: "/account-deletion" },
};

export default async function AccountDeletionPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ profile }, params] = await Promise.all([getCurrentProfile(), searchParams]);
  const customer = profile && (profile.accountRole ?? profile.role) === "customer" &&
    profile.status === "active" && !profile.archived_at ? profile : null;
  const { data: request, error } = customer
    ? await createSupabaseAdminClient().from("customer_account_deletion_requests")
      .select("id").eq("profile_id", customer.id).maybeSingle()
    : { data: null, error: null };

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="deletion-title">
        <p className={styles.brand}>PowerSemi · SEN</p>
        <h1 id="deletion-title">Delete your PowerSemi account</h1>
        <p>SEN reviews your request before deleting your account and associated data, including your profile and saved delivery addresses. This affects your sign-in on both PowerSemi and SEN.</p>
        <p>Order, invoice and payment information may be kept where required for legal, accounting or fraud-prevention purposes. See the <Link href="/privacy">SEN Privacy Policy</Link>.</p>
        {request ? (
          <div role="status" className={styles.receipt}>
            <h2>Deletion request received</h2>
            <p>Your request is awaiting review by SEN.</p>
            <p>Reference {request.id}</p>
          </div>
        ) : error ? (
          <p role="alert">Your request status could not be loaded. Please try again or contact SEN below.</p>
        ) : customer ? (
          <form action={requestAccountDeletion} className={styles.form}>
            {params.error === "confirm" ? <p role="alert">Confirm that you want to request deletion.</p> : null}
            {params.error === "save" ? <p role="alert">Your request could not be saved. Please try again.</p> : null}
            <label>
              <input type="checkbox" name="confirm" value="yes" required />
              <span>I request deletion of my PowerSemi and SEN customer account and associated personal data.</span>
            </label>
            <button type="submit" className={styles.button}>Submit deletion request</button>
          </form>
        ) : profile?.status === "active" && !profile.archived_at ? (
          <p>To submit a request, sign in with the customer account you want to delete.</p>
        ) : (
          <Link className={styles.button} href={accountDeletionLogin}>Sign in to request deletion</Link>
        )}
        <p className={styles.help}>
          Can’t sign in? <a href="mailto:szwaqia@vip.163.com?subject=PowerSemi%20account%20deletion%20request">Email SEN to request deletion</a>.
          Include your PowerSemi username or the email you use to sign in. SEN will help verify ownership.
        </p>
      </section>
    </main>
  );
}
