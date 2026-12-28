import { cookies, headers } from "next/headers";
import Image from "next/image";
import { redirect } from "next/navigation";
import { checkoutProductWithEps, type EpsProductCheckoutState } from "@/app/products/[slug]/eps-actions";
import { EpsProductOrderForm } from "@/components/catalog/EpsProductOrderForm";
import { brandOrigin, category } from "@/lib/attara/access";
import { attaraCheckoutTarget } from "@/lib/attara/order";
import { customerContactEmail } from "@/lib/auth/powersemi-credentials";
import { getCurrentProfile } from "@/lib/auth/session";
import { getPublicProduct } from "@/lib/catalog/products";
import { checkoutBillingChoice } from "@/lib/customers/billing-server";
import { attaraResumePath, openAttaraIntent, resolveAttaraPack, type AttaraIntent } from "@/lib/orders/attara-checkout";
import { hasEpsShippingLocation } from "@/lib/orders/checkout-contact";
import { checkoutIntentSecret } from "@/lib/orders/powersemi-checkout";
import { shippingContact } from "@/lib/orders/quick-shipping";
import { availableEpsGateway } from "@/lib/payments/eps-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Al Attara checkout", robots: { index: false, follow: false } };

async function readIntent(id: string | undefined) {
  const target = attaraCheckoutTarget();
  if (!target || (await headers()).get("host") !== new URL(target.origin).host) return null;
  const token = (await cookies()).get(target.cookie)?.value;
  return openAttaraIntent(token, id, checkoutIntentSecret());
}

async function selectedPack(intent: AttaraIntent) {
  const [product, scope] = await Promise.all([getPublicProduct(intent.slug), category()]);
  if (!product || product.business_category_id !== scope.id) return null;
  // A card for a variable fragrance has no chosen option. Ask on its product page.
  if (product.product_type === "variable" && !intent.variationId) {
    redirect(brandOrigin() + "/products/" + product.slug + "#purchase");
  }
  const pack = resolveAttaraPack(product, scope.id, intent);
  return pack && { ...pack, product };
}

async function pay(id: string, reviewedTotal: string, previous: EpsProductCheckoutState, form: FormData) {
  "use server";
  const intent = await readIntent(id);
  if (!intent) return { error: "Checkout expired. Choose the fragrance again on Al Attara." };
  const pack = await selectedPack(intent);
  if (!pack || pack.total !== reviewedTotal) return { error: "The price or availability changed. Check the pack on Al Attara." };
  form.set("operation_id", intent.id);
  form.set("expected_total", pack.total);
  form.set("quantity", String(intent.quantity));
  form.delete("variation_id");
  if (intent.variationId) form.set("variation_id", intent.variationId);
  form.delete("show_gateway_progress");
  return checkoutProductWithEps({ id: pack.product.id, slug: pack.product.slug }, previous, form);
}

function Checkout({ children, back }: { children: React.ReactNode; back: string }) {
  return <main className="min-h-screen bg-[#f7f6ef] px-4 py-8 text-[#123d31] sm:py-16">
    <div className="mx-auto max-w-lg">
      <div className="flex items-center justify-between gap-3 border-b border-[#cfd9d2] pb-5">
        <span className="text-xl font-bold tracking-tight">SEN <span className="font-normal">Checkout</span></span>
        <a className="text-sm font-semibold underline underline-offset-4" href={back}>Back to Al Attara</a>
      </div>
      <p className="mt-8 text-xs font-bold uppercase tracking-[.19em] text-[#896329]">Al Attara</p>
      <h1 className="mt-2 font-serif text-4xl">Payment details</h1>
      <div className="mt-6 space-y-4">{children}</div>
    </div>
  </main>;
}

export default async function AttaraCheckout({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const target = attaraCheckoutTarget();
  const intent = await readIntent(request);
  const back = (target?.shop ?? "https://alattara.sen.com.bd") + "/products";
  if (!intent || !target) return <Checkout back={back}>This checkout expired. Select the pack again on Al Attara.</Checkout>;

  const returnTo = back + "/" + intent.slug + "#purchase";
  const login = "/login?" + new URLSearchParams({ next: attaraResumePath(intent.id) });
  const [{ user, profile }, pack, gateway] = await Promise.all([
    getCurrentProfile(), selectedPack(intent), availableEpsGateway(),
  ]);
  if (!pack) return <Checkout back={returnTo}>This pack or quantity is unavailable. Check the options on Al Attara.</Checkout>;
  const preview = target.local && process.env.NODE_ENV === "development" && !gateway;
  if (!user && !preview) redirect(login);
  if (user && (profile?.status !== "active" || profile.archived_at || !["customer", "admin"].includes(profile.role))) {
    return <Checkout back={returnTo}>Use an active SEN customer account to order.</Checkout>;
  }

  const { product, total, changed, option } = pack;
  const amount = new Intl.NumberFormat("en-BD", { minimumFractionDigits: 2 }).format(Number(total));
  const photo = product.images.find(image => image.primary) ?? product.images[0];
  const line = <div className="flex items-center gap-4">
    {photo && <Image src={photo.url} alt="" unoptimized width={78} height={78} className="size-[78px] shrink-0 rounded-lg object-cover" />}
    <div>
      <h2 className="text-lg font-semibold">{product.name}</h2>
      {option && <p className="text-sm">{option}</p>}
    </div>
  </div>;
  const summary = <section className="rounded-2xl border border-[#d8ded8] bg-white p-5 shadow-sm">
    {line}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e9ebe7] pt-4">
      <span>Quantity · {intent.quantity}</span><strong className="text-xl">BDT {amount}</strong>
    </div>
  </section>;
  const notice = changed && <p role="status">The price changed. Review the updated total before continuing.</p>;
  if (!gateway || !user || !profile) return <Checkout back={returnTo}>
    {summary}{notice}
    {preview ? <div className="rounded-2xl bg-[#103c30] p-5 text-white">
      <h2 className="font-semibold">Local preview · EPS payments are off</h2>
      <p className="mt-2 text-sm leading-6">Your selection reached SEN. No order was placed and no payment was taken.</p>
      {!user && <a className="mt-3 inline-block font-semibold text-white underline underline-offset-4" href={login}>Sign in to SEN</a>}
    </div> : <p role="alert">Online payment is temporarily unavailable. Please try again later.</p>}
  </Checkout>;

  const [{ data, error }, billing] = await Promise.all([
    createSupabaseAdminClient().from("customer_addresses")
      .select("id,recipient_name,phone,address_line_1,address_line_2,city,postal_code,country_code,is_default_shipping")
      .eq("profile_id", profile.id).order("is_default_shipping", { ascending: false }).order("created_at"),
    checkoutBillingChoice(profile.id),
  ]);
  if (error) return <Checkout back={returnTo}>Delivery details could not be loaded. Try again later.</Checkout>;
  const addresses = data ?? [];
  const defaults = addresses.filter(address => address.is_default_shipping);
  const ready = defaults.length === 1 && hasEpsShippingLocation(defaults[0]);
  return <Checkout back={returnTo}>
    {line}
    {notice}
    <EpsProductOrderForm
      details={{
        operationId: intent.id, signedIn: true, testMode: gateway.test_mode, addresses, billing,
        email: customerContactEmail(profile.email, user.email), ...shippingContact(profile),
      }}
      selection={{ quantity: intent.quantity, variationId: intent.variationId ?? null }}
      total={total}
      action={pay.bind(null, intent.id, total)}
      express={!changed && ready && !billing ? "auto" : "review"}
    />
  </Checkout>;
}
