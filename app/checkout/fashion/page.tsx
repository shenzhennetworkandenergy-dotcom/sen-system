import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkoutProductWithEps, type EpsProductCheckoutState } from "@/app/products/[slug]/eps-actions";
import { EpsProductOrderForm, epsProductFormId } from "@/components/catalog/EpsProductOrderForm";
import { customerContactEmail } from "@/lib/auth/powersemi-credentials";
import { getCurrentProfile } from "@/lib/auth/session";
import { getPublicProduct } from "@/lib/catalog/products";
import { hasEpsShippingLocation } from "@/lib/orders/checkout-contact";
import { epsProductResumePath, epsProductTotal } from "@/lib/orders/eps-product-checkout";
import { fashionExpressMode, fashionIntentCookie, fashionLocalMode, fashionResumePath, openFashionIntent } from "@/lib/orders/fashion-checkout";
import { checkoutIntentSecret } from "@/lib/orders/powersemi-checkout";
import { checkoutBillingChoice } from "@/lib/customers/billing-server";
import { shippingContact } from "@/lib/orders/quick-shipping";
import { getPaymentOrigin } from "@/lib/payments/eps-config";
import { availableEpsGateway, findOpenProductEpsCheckout } from "@/lib/payments/eps-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function readIntent(id: string | undefined) {
  const local = fashionLocalMode(getPaymentOrigin(), process.env.EPS_LIVE_ENABLED === "true");
  const token = (await cookies()).get(fashionIntentCookie(local))?.value;
  return token ? openFashionIntent(token, id, checkoutIntentSecret()) : null;
}

async function continueFashionCheckout(id: string, expectedTotal: string,
  previous: EpsProductCheckoutState, form: FormData) {
  "use server";
  const intent = await readIntent(id);
  if (!intent) return { error: "This checkout expired. Start again on SEN Fashion." };
  const product = await getPublicProduct(intent.slug);
  if (!product || product.businessCategory.slug !== "garments" ||
      product.product_type !== "simple" || product.currency !== "BDT") {
    return { error: "This product is no longer available for direct checkout." };
  }
  form.set("operation_id", intent.id);
  form.set("quantity", String(intent.quantity));
  form.set("expected_total", expectedTotal);
  form.delete("variation_id");
  return checkoutProductWithEps({ id: product.id, slug: product.slug }, previous, form);
}

function PaymentPage({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-lg px-6 py-16">
    <p className="text-sm font-semibold">SEN Fashion</p>
    <h1 className="mt-2 text-2xl font-bold">EPS checkout</h1>
    <div className="mt-5 rounded-xl border p-5">{children}</div>
  </main>;
}

export default async function FashionCheckout({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const intent = await readIntent(request);
  if (!intent) return <PaymentPage>This checkout has expired. Choose your product again on SEN Fashion.</PaymentPage>;

  const { user, profile } = await getCurrentProfile();
  if (!user) redirect("/login?" + new URLSearchParams({ next: fashionResumePath(intent.id) }));
  if (profile?.status !== "active" || profile.archived_at || !["customer", "admin"].includes(profile.role)) {
    return <PaymentPage>An active SEN customer account is required to order.</PaymentPage>;
  }

  const product = await getPublicProduct(intent.slug);
  if (!product || product.businessCategory.slug !== "garments" || product.currency !== "BDT") {
    return <PaymentPage>This product is no longer available for direct checkout.</PaymentPage>;
  }
  if (product.product_type === "variable") {
    redirect(epsProductResumePath(product.slug, { quantity: intent.quantity, variationId: null }));
  }

  const currentTotal = epsProductTotal(product.sale_price ?? product.regular_price, intent.quantity);
  if (!currentTotal || (product.available < intent.quantity &&
      !(await findOpenProductEpsCheckout(profile.id, product.id, null)))) {
    return <PaymentPage>The requested quantity is no longer available. Check the current stock on SEN Fashion.</PaymentPage>;
  }

  const [gateway, { data: addresses, error }] = await Promise.all([
    availableEpsGateway(),
    createSupabaseAdminClient().from("customer_addresses")
      .select("id,recipient_name,phone,address_line_1,address_line_2,city,postal_code,country_code,is_default_shipping")
      .eq("profile_id", profile.id).order("is_default_shipping", { ascending: false }).order("created_at"),
  ]);
  if (!gateway || error) return <PaymentPage>EPS checkout is temporarily unavailable. Try again from SEN Fashion.</PaymentPage>;

  const saved = addresses ?? [];
  const canUseDefault = saved.some((address) => address.is_default_shipping && hasEpsShippingLocation(address));
  return <PaymentPage>
    <h2 className="font-semibold">{product.name}</h2>
    {currentTotal !== intent.total ? <p role="status" className="mt-3">The price changed. Review the updated total before continuing.</p> : null}
    <input type="hidden" form={epsProductFormId} name="quantity" value={intent.quantity} />
    <EpsProductOrderForm
      details={{
        operationId: intent.id, signedIn: true, testMode: gateway.test_mode,
        email: customerContactEmail(profile.email, user.email), ...shippingContact(profile), billing: await checkoutBillingChoice(profile.id), addresses: saved,
      }}
      selection={{ quantity: intent.quantity, variationId: null }}
      total={currentTotal}
      action={continueFashionCheckout.bind(null, intent.id, currentTotal)}
      express={fashionExpressMode(currentTotal, intent.total, canUseDefault)}
    />
  </PaymentPage>;
}
