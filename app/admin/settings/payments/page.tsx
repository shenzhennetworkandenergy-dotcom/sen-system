import { connection } from "next/server";

import { DashboardShell } from "@/components/dashboard/Shell";
import { requireProfile } from "@/lib/auth/session";
import { documentBankFields, readDocumentBankDetails } from "@/lib/documents/bank-details";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { saveDocumentBankDetailsAction, saveGatewayAction } from "./actions";
import Link from "next/link";
import { epsConfigured } from "@/lib/payments/eps-config";

export const dynamic = "force-dynamic";

type GatewayRow = {
  id: string;
  name: string;
  adapter: string;
  enabled: boolean;
  test_mode: boolean;
  display_order: number;
  secret_env_prefix: string;
  public_config: Record<string, unknown> | null;
};

export default async function PaymentSettings({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  await connection();
  await requireProfile(["admin"]);
  const notice = await searchParams;
  const [{ data, error }, bank] = await Promise.all([
    createSupabaseAdminClient().from("payment_gateways").select("*").order("display_order"),
    readDocumentBankDetails(),
  ]);

  return (
    <DashboardShell
      admin
      title="Payment settings"
      subtitle="Manage payment gateways and bank details for sales documents."
    >
      {notice.success ? (
        <p className="rounded-xl bg-emerald-50 p-4 text-emerald-950">
          {notice.success}
        </p>
      ) : null}
      {notice.error || error ? (
        <p className="rounded-xl bg-red-50 p-4 text-red-950">
          {notice.error ?? "Unable to load payment gateways."}
        </p>
      ) : null}
      <p className="mt-4 rounded-xl border bg-amber-50 p-4 text-sm text-amber-950">
        Provider credentials remain private on the server. EPS uses separate sandbox and live connections. A live payment requires an enabled live connection and a receiving Admin.
      </p>
      <Link href="/admin/settings/payments/eps" className="mt-4 inline-block rounded-xl border px-4 py-3 font-bold">EPS payment history & verification →</Link>
      <section id="bank-details" className="mt-5 scroll-mt-24 rounded-2xl border bg-[var(--surface)] p-5">
        <h2 className="text-xl font-bold">Bank details on invoices and quotations</h2>
        <p className="mt-1 text-sm text-[var(--muted-text)]">
          The saved details appear beside the total on Sales Invoice and Quotation printouts and PDFs.
        </p>
        {bank.unavailable ? (
          <p className="mt-3 text-sm text-red-800">Unable to load bank details. Reload the page before editing.</p>
        ) : (
          <form action={saveDocumentBankDetailsAction} className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {documentBankFields.map(({ name, label, maxLength, required }) => (
              <label key={name} className="min-w-0 text-sm font-semibold">
                {label}
                <input
                  name={name}
                  defaultValue={bank.details?.[name] ?? ""}
                  maxLength={maxLength}
                  required={required}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                />
              </label>
            ))}
            <div className="md:col-span-2 lg:col-span-3">
              <button type="submit" className="rounded-lg bg-[var(--primary)] px-4 py-2 font-bold text-[var(--primary-foreground)]">
                Save bank details
              </button>
            </div>
          </form>
        )}
      </section>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {((data ?? []) as GatewayRow[]).map((gateway) => (
          <form
            key={gateway.id}
            action={saveGatewayAction.bind(null, gateway.id)}
            className="rounded-2xl border bg-[var(--surface)] p-5"
          >
            <h2 className="text-xl font-bold">{gateway.name}</h2>
            {gateway.adapter==="eps"?<p className="mt-2 text-sm font-semibold">{epsConfigured(gateway.test_mode)?"Server connection configured":"Server connection not configured"} · {gateway.test_mode?"Sandbox":"Live"}</p>:null}
            <p className="text-sm text-[var(--muted-text)]">
              Adapter: {gateway.adapter} · Environment prefix:{" "}
              {gateway.secret_env_prefix}
            </p>
            <div className="mt-4 grid gap-3">
              <label>
                <input
                  name="enabled"
                  type="checkbox"
                  defaultChecked={gateway.enabled}
                  className="mr-2"
                />
                Enabled
              </label>
              <label>
                <input
                  name="test_mode"
                  type="checkbox"
                  defaultChecked={gateway.test_mode}
                  className="mr-2"
                />
                Test mode
              </label>
              <label className="text-sm font-semibold">
                Display order
                <input
                  name="display_order"
                  type="number"
                  defaultValue={gateway.display_order}
                  className="mt-1 w-full rounded-lg border p-2"
                />
              </label>
              <label className="text-sm font-semibold">
                Description
                <input
                  name="description"
                  defaultValue={String(
                    gateway.public_config?.description ?? "",
                  )}
                  className="mt-1 w-full rounded-lg border p-2"
                />
              </label>
              {gateway.adapter!=="eps"?<label className="text-sm font-semibold">
                Checkout API path
                <input
                  name="checkout_path"
                  defaultValue={String(
                    gateway.public_config?.checkout_path ?? "",
                  )}
                  className="mt-1 w-full rounded-lg border p-2"
                />
              </label>:null}
            </div>
            <button className="mt-4 rounded-lg bg-[var(--primary)] px-4 py-2 font-bold text-[var(--primary-foreground)]">
              Save gateway
            </button>
          </form>
        ))}
      </div>
    </DashboardShell>
  );
}
