import Link from "next/link";
import { DashboardShell } from "@/components/dashboard/Shell";
import { requireProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const requestTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

export default async function DeletionRequestsPage() {
  await requireProfile(["admin"]);
  const { data, error } = await createSupabaseAdminClient()
    .from("customer_account_deletion_requests")
    .select("id, requested_at, profile_id, profiles(full_name)")
    .order("requested_at", { ascending: true });

  return (
    <DashboardShell admin title="Account deletion requests" subtitle="Review requests to delete PowerSemi and SEN customer accounts and associated data.">
      <Link href="/admin/users" className="mb-4 inline-block font-semibold underline">Back to Users</Link>
      {error ? <p role="alert">Unable to load account deletion requests.</p> : null}
      {data?.length === 0 ? <p>No account deletion requests.</p> : null}
      <ul className="grid gap-3">
        {(data ?? []).map((request) => {
          const profile = request.profiles as unknown as { full_name: string | null } | null;
          return (
            <li key={request.id} className="rounded-xl border bg-[var(--surface)] p-4">
              <Link href={`/admin/users/${request.profile_id}`} className="font-semibold underline">{profile?.full_name || "Open customer profile"}</Link>
              <p className="mt-1 text-sm">Requested {requestTime.format(new Date(request.requested_at))} Bangladesh time</p>
              <p className="break-all text-sm text-[var(--muted-text)]">Reference {request.id}</p>
            </li>
          );
        })}
      </ul>
    </DashboardShell>
  );
}
