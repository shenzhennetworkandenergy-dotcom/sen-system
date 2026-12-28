import Image from "next/image";
import { redirect } from "next/navigation";
import { checkoutProductWithEps } from "@/app/products/[slug]/eps-actions";
import { brandOrigin, category, classifyCustomer } from "@/lib/attara/access";
import { readDelivery } from "@/lib/attara/delivery";
import { attaraCheckoutTarget, readAttaraIntent } from "@/lib/attara/order";
import { customerContactEmail } from "@/lib/auth/powersemi-credentials";
import { getCurrentProfile, type Profile } from "@/lib/auth/session";
import { getPublicProduct } from "@/lib/catalog/products";
import { checkoutBillingChoice } from "@/lib/customers/billing-server";
import { attaraResumePath, resolveAttaraPack, type AttaraIntent } from "@/lib/orders/attara-checkout";
import { hasEpsShippingLocation, isValidCheckoutPhone } from "@/lib/orders/checkout-contact";
import { readEpsProductSelection, type EpsShippingAddress } from "@/lib/orders/eps-product-checkout";
import { shippingContact } from "@/lib/orders/quick-shipping";
import { availableEpsGateway } from "@/lib/payments/eps-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { OrderForm, type OrderState } from "./OrderForm";

export const metadata = { title: "Al Attara checkout", robots: { index: false, follow: false } };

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

function active(profile: Profile | null): profile is Profile {
  return profile?.status === "active" && !profile.archived_at && ["customer", "admin"].includes(profile.role);
}

function login(id: string) {
  return "/login?" + new URLSearchParams({ next: attaraResumePath(id) });
}

function usable(address: EpsShippingAddress) {
  return address.recipient_name.trim() && address.address_line_1.trim() && isValidCheckoutPhone(address.phone) && hasEpsShippingLocation(address);
}

function addressesFor(profileId: string) {
  return createSupabaseAdminClient().from("customer_addresses")
    .select("id,recipient_name,phone,address_line_1,address_line_2,city,postal_code,country_code,is_default_shipping")
    .eq("profile_id", profileId);
}

async function pay(id: string, profileId: string, reviewedPrice: number | null, preview: boolean,
  _state: OrderState, form: FormData): Promise<OrderState> {
  "use server";
  const intent = await readAttaraIntent(id);
  if (!intent) return { error: "Checkout expired. Choose the fragrance again on Al Attara." };
  const { user, profile } = await getCurrentProfile();
  if (!user) redirect(login(intent.id));
  if (!active(profile) || profile.id !== profileId) return { error: "Your account changed. Reopen this product to order." };

  // Only quantity is adjustable. Re-check the original product, option, stock and unit price on SEN.
  const selection = readEpsProductSelection(form.get("quantity"), intent.variationId ?? null);
  if (!selection) return { error: "Enter a whole quantity between 1 and 99." };
  const pack = await selectedPack({ ...intent, quantity: selection.quantity });
  if (!pack || pack.unitPrice !== reviewedPrice) return { error: "The price or stock changed. Reload to review the pack." };
  const gateway = await availableEpsGateway();
  const local = !!attaraCheckoutTarget()?.local && process.env.NODE_ENV === "development" && !gateway;
  if (preview !== local || (!local && !gateway)) return { error: "Payment availability changed. Reload this page." };

  const saved = form.get("address_id");
  let delivery = readDelivery(form);
  if (saved !== "new") {
    if (typeof saved !== "string" || !/^[a-f0-9-]{36}$/i.test(saved)) return { error: "Choose your delivery address." };
    const { data } = await addressesFor(profile.id).eq("id", saved).maybeSingle();
    if (!data || !usable(data)) return { error: "Please select a valid shipping address." };
    delivery = { recipient: data.recipient_name, phone: data.phone, city: data.city,
      address: data.address_line_1, thana: data.address_line_2 ?? "" };
  }
  if (!delivery) return { error: "Check the recipient name, phone, district, thana and address." };
  const { data: addressId, error } = await createSupabaseAdminClient().rpc("attara_default_shipping", {
    actor_profile_id: profile.id, saved_id: saved === "new" ? null : saved,
    recipient: delivery.recipient, contact: delivery.phone, street: delivery.address,
    district: delivery.city, thana: delivery.thana,
  });
  if (error || !addressId) return { error: "Could not save your delivery address. Please try again." };
  if (local) return { preview: { total: pack.total, quantity: selection.quantity,
    delivery: [delivery.recipient, delivery.address, delivery.thana, delivery.city].filter(Boolean).join(", ") } };

  const order = new FormData();
  order.set("operation_id", intent.id);
  order.set("expected_total", pack.total);
  order.set("quantity", String(selection.quantity));
  if (intent.variationId) order.set("variation_id", intent.variationId);
  order.set("address_id", addressId);
  order.set("billing_phone", delivery.phone);
  order.set("billing_email", customerContactEmail(profile.email, user.email));
  if (form.get("billing_identity") === "personal") order.set("billing_identity", "personal");
  return checkoutProductWithEps({ id: pack.product.id, slug: pack.product.slug }, {}, order);
}

function Checkout({ children, back }: { children: React.ReactNode; back: string }) {
  return <main className="min-h-screen bg-[#f7f6ef] px-4 py-6 text-[#123d31] sm:py-8">
    <div className="mx-auto max-w-xl">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.19em] text-[#896329]">Al Attara</p>
          <h1 className="mt-1 font-serif text-3xl">Order now</h1>
        </div>
        <a className="text-sm font-semibold underline underline-offset-4" href={back}>Back to product</a>
      </div>
      {children}
    </div>
  </main>;
}

export default async function AttaraCheckout({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const target = attaraCheckoutTarget();
  const intent = await readAttaraIntent(request);
  const back = (target?.shop ?? "https://alattara.sen.com.bd") + "/products";
  if (!intent || !target) return <Checkout back={back}>This checkout expired. Select the pack again on Al Attara.</Checkout>;

  const returnTo = back + "/" + intent.slug + "#purchase";
  const [{ user, profile }, pack] = await Promise.all([getCurrentProfile(), selectedPack(intent)]);
  if (!pack) return <Checkout back={returnTo}>This pack or quantity is unavailable. Check the options on Al Attara.</Checkout>;
  if (!user) redirect(login(intent.id));
  if (!active(profile)) return <Checkout back={returnTo}>Use an active SEN customer account to order.</Checkout>;
  const [gateway, { data, error }, billing, classified] = await Promise.all([
    availableEpsGateway(),
    addressesFor(profile.id).order("is_default_shipping", { ascending: false }).order("created_at"),
    checkoutBillingChoice(profile.id),
    profile.accountRole === "customer" ? classifyCustomer(profile.id) : true,
  ]);
  if (!classified || error) return <Checkout back={returnTo}>Could not load your account. Please try again.</Checkout>;
  const preview = target.local && process.env.NODE_ENV === "development" && !gateway;
  if (!preview && !gateway) return <Checkout back={returnTo}>Online payment is temporarily unavailable.</Checkout>;
  const { product, changed, option } = pack;
  const photo = product.images.find(image => image.primary) ?? product.images[0];
  const line = <div className="flex items-center gap-4">
    {photo && <Image src={photo.url} alt="" unoptimized width={68} height={68} className="size-[68px] shrink-0 rounded-lg object-contain" />}
    <div>
      <h2 className="text-base font-semibold">{product.name}</h2>
      {option && <p className="text-sm">{option}</p>}
    </div>
  </div>;
  return <Checkout back={returnTo}>
    {changed && <p role="status" className="mb-4">The price changed. Review the updated total before continuing.</p>}
    <OrderForm key={intent.id} product={line} quantity={intent.quantity} unitPrice={pack.unitPrice} available={pack.available}
      addresses={(data ?? []).filter(usable)} contact={shippingContact(profile)} billing={billing}
      local={preview} testMode={!!gateway?.test_mode} action={pay.bind(null, intent.id, profile.id, pack.unitPrice, preview)} />
  </Checkout>;
}
