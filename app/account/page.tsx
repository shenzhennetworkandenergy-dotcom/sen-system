import Image from "next/image";
import Link from "next/link";

import { DashboardShell } from "@/components/dashboard/Shell";
import { CustomerDashboardOrders } from "@/components/dashboard/CustomerDashboardOrders";
import styles from "@/components/dashboard/customer-dashboard.module.css";
import { requireProfile } from "@/lib/auth/session";
import { getCustomerDashboardOrders } from "@/lib/orders/customer-dashboard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const modules = [
  { label: "Notifications", href: "/account/notifications" },
  { label: "Edit Profile", href: "/account/profile" },
  { label: "Shipping Addresses", href: "/account/addresses" },
  { label: "Sales History", href: "/account/sales" },
  { label: "Quotations", href: "/account/quotations" },
  { label: "Messages", href: "/account/messages" },
  { label: "RMB Requests", href: "/account/rmb-payments" },
  { label: "Cargo", href: "/account/cargo" },
];

export default async function AccountPage() {
  const { profile } = await requireProfile(["customer", "admin"]);
  const db = createSupabaseAdminClient();
  const [{ data: addresses }, { data: fullProfile }, { count: unreadCount }, { orders, metrics, trackingActive }] =
    await Promise.all([
    db
      .from("customer_addresses")
      .select("*")
      .eq("profile_id", profile.id)
      .order("is_default_shipping", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(3),
    db
      .from("profiles")
      .select("avatar_emoji,avatar_path")
      .eq("id", profile.id)
      .single(),
    db
      .from("customer_notifications")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", profile.id)
      .eq("notification_portal", "customer")
      .is("read_at", null),
    getCustomerDashboardOrders(profile.id),
  ]);
  const signed = fullProfile?.avatar_path
    ? await db.storage
        .from("profile-avatars")
        .createSignedUrl(fullProfile.avatar_path, 3600)
    : null;
  const name = profile.full_name?.trim();
  const summary = [
    { label: "Active orders", href: "/account/orders?status=active", value: metrics.active, tone: styles.blue, mark: "▣" },
    { label: "Delivered", href: "/account/orders?status=delivered", value: metrics.delivered, tone: styles.green, mark: "✓" },
    { label: "Documents ready", value: metrics.documents, tone: styles.violet, mark: "▤" },
  ];

  return (
    <DashboardShell
      title="Customer Dashboard"
      subtitle={name ? "Welcome, " + name + "." : "Track your SEN orders and purchase documents."}
      headingClassName={styles.hero}
      headingActions={
        <Link href="/account/quotations/new" className={styles.heroAction + " mt-2 inline-flex w-fit shrink-0 rounded-lg px-4 py-2.5 text-sm font-bold sm:mt-0"}>
          Create Quotation
        </Link>
      }
    >
      <div className={styles.dashboard}>
        <dl className={styles.metrics} aria-label="Order summary">
          {summary.map(({ label, value, tone, mark, href }) => (
            <div className={styles.metric} key={label}>
              <span className={styles.icon + " " + tone} aria-hidden="true">{mark}</span>
              <div>
                <dt>{href && value > 0 ? <Link href={href} prefetch={false}>{label}</Link> : label}</dt>
                <dd>{value}</dd>
              </div>
            </div>
          ))}
        </dl>
        <CustomerDashboardOrders orders={orders} trackingActive={trackingActive} />
        <nav className={styles.services} aria-label="Customer services">
          {modules.map(({ href, label }) => (
            <Link href={href} key={href} className={styles.action}>
              {label}{href === "/account/notifications" && unreadCount ? " (" + unreadCount + " new)" : ""}
            </Link>
          ))}
        </nav>
        <details className={styles.accountDetails}>
          <summary>Profile and saved addresses</summary>
          <section className="mt-3 grid gap-6 lg:grid-cols-3" aria-label="Profile and saved addresses">
            <div className="rounded-xl border bg-[var(--surface)] p-6 lg:col-span-2">
              <div className="flex items-center gap-4">
                <div className="relative grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-slate-100 text-4xl">
                  {signed?.data?.signedUrl ? (
                    <Image
                      src={signed.data.signedUrl}
                      alt="Profile"
                      fill
                      unoptimized
                      sizes="80px"
                      className="object-cover"
                    />
                  ) : (
                    (fullProfile?.avatar_emoji ?? "🙂")
                  )}
                </div>
                <div>
                  <h2 className="text-xl font-semibold">Profile</h2>
                  <Link
                    href="/account/profile"
                    className="text-sm font-semibold text-[var(--primary)]"
                  >
                    Edit profile →
                  </Link>
                </div>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <p>
                  <b>Name:</b> {profile.full_name ?? "Not provided"}
                </p>
                <p>
                  <b>Email:</b> {profile.email}
                </p>
                <p>
                  <b>Phone:</b> {profile.phone ?? "Not provided"}
                </p>
                <p>
                  <b>Country:</b>{" "}
                  {profile.country_name ?? profile.country_code ?? "Bangladesh"}
                </p>
                <p>
                  <b>Customer type:</b> {profile.customer_type ?? "individual"}
                </p>
                <p>
                  <b>Company:</b> {profile.company_name ?? "—"}
                </p>
              </div>
            </div>
            <div className="rounded-xl border bg-[var(--surface)] p-6">
              <h2 className="text-xl font-semibold">Saved addresses</h2>
              <div className="mt-3 space-y-3">
                {(addresses ?? []).map((address) => (
                  <div
                    key={address.id}
                    className="rounded-lg bg-[var(--muted-surface)] p-3 text-sm"
                  >
                    <b>{address.map_label || address.recipient_name}</b>
                    {address.is_default_shipping ? (
                      <span className="ml-2 text-xs text-emerald-700">Default</span>
                    ) : null}
                    <p>
                      {address.address_line_1}, {address.city} ·{" "}
                      {address.country_code}
                    </p>
                  </div>
                ))}
                {!addresses?.length ? (
                  <p className="text-sm text-[var(--muted-text)]">
                    No saved address yet.
                  </p>
                ) : null}
              </div>
              <Link
                href="/account/addresses"
                className="mt-4 inline-block font-semibold text-[var(--primary)]"
              >
                Manage addresses →
              </Link>
            </div>
          </section>
        </details>
      </div>
    </DashboardShell>
  );
}
