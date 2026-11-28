import Link from "next/link";
import { connection } from "next/server";
import { DashboardShell } from "@/components/dashboard/Shell";
import { QuickShippingFields } from "@/components/orders/QuickShippingFields";
import { requireProfile } from "@/lib/auth/session";
import { shippingContact } from "@/lib/orders/quick-shipping";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { deleteAddressAction, saveAddressAction } from "./actions";

export default async function AddressesPage({ searchParams }: { searchParams: Promise<{ success?: string; error?: string }> }) {
  await connection();
  const { profile } = await requireProfile(["customer", "admin"]);
  const notice = await searchParams;
  const { data: addresses, error } = await createSupabaseAdminClient()
    .from("customer_addresses")
    .select("*")
    .eq("profile_id", profile.id)
    .order("is_default_shipping", { ascending: false })
    .order("updated_at", { ascending: false });
  if (error) throw new Error("Unable to load your addresses.");

  return (
    <DashboardShell title="Shipping addresses" subtitle="Manage delivery addresses for future orders.">
      <div className="mb-5 flex gap-3">
        <Link href="/account" className="font-semibold text-[var(--primary)]">← My Account</Link>
        <Link href="/account/orders" className="font-semibold text-[var(--primary)]">My Orders</Link>
      </div>
      {notice.success ? <p role="status" className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-green-900">{notice.success}</p> : null}
      {notice.error ? <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">{notice.error}</p> : null}
      <section className="grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
        <form action={saveAddressAction.bind(null, "addresses")} className="self-start space-y-4 rounded-2xl border bg-[var(--surface)] p-5">
          <h2 className="text-lg font-semibold">Add address</h2>
          <QuickShippingFields {...shippingContact(profile)} />
          <button className="rounded-xl bg-[var(--primary)] px-5 py-3 font-semibold text-[var(--primary-foreground)]">Save address</button>
        </form>
        <div>
          <h2 className="text-lg font-semibold">Saved addresses</h2>
          <div className="mt-4 grid gap-4">
            {(addresses ?? []).map((address) => (
              <article key={address.id} className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border bg-[var(--surface)] p-5">
                <div>
                  <h3 className="font-semibold">
                    {address.recipient_name}
                    {address.is_default_shipping ? <span className="ml-2 rounded-full bg-green-50 px-2 py-1 text-xs text-green-800">Default</span> : null}
                  </h3>
                  <p className="mt-2 whitespace-pre-line text-sm">
                    {[address.address_line_1, address.address_line_2, address.area, address.city, address.region, address.country_code].filter(Boolean).join(", ")}
                    <br />{address.phone}
                  </p>
                </div>
                <form action={deleteAddressAction}>
                  <input type="hidden" name="id" value={address.id} />
                  <button className="text-sm font-semibold text-red-700">Delete</button>
                </form>
              </article>
            ))}
            {!addresses?.length ? <p className="rounded-2xl border bg-[var(--surface)] p-8 text-center text-[var(--muted-text)]">No saved addresses yet.</p> : null}
          </div>
        </div>
      </section>
    </DashboardShell>
  );
}
