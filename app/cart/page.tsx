import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { CartCheckout, type CartLine } from "@/components/cart/CartCheckout";
import { SavedCheckoutActions } from "@/components/cart/SavedCheckoutActions";
import { Container } from "@/components/ui/Container";
import { QuickShippingFields } from "@/components/orders/QuickShippingFields";
import { getCurrentProfile, requireProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { availableEpsGateway, getPendingEpsCheckoutChanges, getRecoverableEpsCheckouts, hasEpsCheckoutExpired } from "@/lib/payments/eps-server";
import { customerCashOnDeliveryEnabled } from "@/lib/payments/customer-cod";
import { money } from "@/lib/orders/types";
import { checkoutUnitPriceCents } from "@/lib/orders/eps-product-checkout";
import { checkoutBillingChoice } from "@/lib/customers/billing-server";
import { shippingContact } from "@/lib/orders/quick-shipping";
import { manageEpsCheckoutAction } from "@/app/account/orders/[id]/pay/actions";
import { saveAddressAction } from "@/app/account/addresses/actions";

import { matchesPreparedItems, orderCartPath } from "@/lib/whatsapp/cart-link";
import { checkoutAction, checkoutOrderLinkAction, updateCartAction } from "./actions";

export const dynamic = "force-dynamic";

type CartProduct = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  sale_price: number | null;
  regular_price: number | null;
  currency: string;
};

type CartVariation = {
  id: string;
  sku: string;
  combination_key: string;
  sale_price: number | null;
  regular_price: number | null;
};

export default async function CartPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string; checkout?: string; order?: string }>;
}) {
  await connection();
  const notice = await searchParams;
  const orderPath = orderCartPath(notice.order);
  if (!(await getCurrentProfile()).user) redirect(orderPath ? "/login?order=" + notice.order : "/login?next=%2Fcart");
  const { profile } = await requireProfile(["customer", "admin"]);
  const db = createSupabaseAdminClient();
  const [eps, codEnabled, savedCheckouts, { requests }] = await Promise.all([
    availableEpsGateway(),
    customerCashOnDeliveryEnabled(),
    getRecoverableEpsCheckouts(profile.id),
    getPendingEpsCheckoutChanges(profile.id),
  ]);
  const removedCheckoutPending = requests.some(({ requested_change }) => requested_change === "remove");
  const { data: cart } = await db
    .from("shopping_carts")
    .select("id")
    .eq("profile_id", profile.id)
    .eq("status", "active")
    .maybeSingle();

  const [{ data: items }, { data: addresses }] = await Promise.all([
    cart
      ? db
          .from("shopping_cart_items")
          .select(
            "id,quantity,products(id,name,slug,sku,sale_price,regular_price,currency),product_variations(id,sku,combination_key,sale_price,regular_price)",
          )
          .eq("cart_id", cart.id)
      : Promise.resolve({ data: [] }),
    db
      .from("customer_addresses")
      .select(
        "id,recipient_name,phone,address_line_1,address_line_2,area,city,region,postal_code,country_code,is_default_shipping",
      )
      .eq("profile_id", profile.id)
      .order("is_default_shipping", { ascending: false }),
  ]);

  const cartLines: CartLine[] = (items ?? []).map((item) => {
    const product = item.products as unknown as CartProduct;
    const variation = item.product_variations as unknown as CartVariation | null;
    const price = Number((variation ? variation.sale_price ?? variation.regular_price : product.sale_price ?? product.regular_price) ?? 0);
    const quantity = Number(item.quantity);
    return {
      id: item.id, slug: product.slug, name: product.name, quantity,
      sku: variation?.sku ?? product.sku, configuration: variation?.combination_key,
      lineTotal: Math.round((checkoutUnitPriceCents(price) ?? Math.round(price * 100)) * quantity) / 100,
    };
  });

  const { data: prepared } = orderPath
    ? await db.from("whatsapp_cart_links").select("id,cart_id,item_ids,selection")
      .eq("id", notice.order).eq("profile_id", profile.id).is("order_id", null)
      .gt("expires_at", new Date().toISOString()).maybeSingle()
    : { data: null };
  const unavailable = notice.order !== undefined && (!prepared || prepared.cart_id !== cart?.id ||
    !matchesPreparedItems(prepared.selection, prepared.item_ids, cartLines));
  const shown = prepared && !unavailable
    ? (prepared.item_ids as string[]).map(id => cartLines.find(item => item.id === id)!)
    : cartLines;

  return (
    <>
      <PublicHeader />
      <main className={prepared ? "min-h-[70vh] bg-slate-50 py-5 text-slate-950" : "min-h-[70vh] bg-slate-50 py-12 text-slate-950"}>
        <Container>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-4xl font-bold text-slate-950">Your cart</h1>
            <Link href="/account/orders#checkout-requests" className="text-sm font-bold text-blue-800">My Orders</Link>
          </div>
          {notice.checkout === "removed-pending-review" || removedCheckoutPending ? (
            <p role="status" className="mt-4 rounded-xl bg-blue-50 p-4 text-blue-950">
              SEN is reviewing the EPS payment status for a checkout you removed.{" "}
              <Link href="/account/orders#checkout-requests" className="font-bold underline">Track the request in My Orders</Link>
            </p>
          ) : null}
          {notice.success ? (
            <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-emerald-900">
              {notice.success}
            </p>
          ) : null}
          {notice.error ? (
            <p className="mt-4 rounded-xl bg-red-50 p-4 text-red-900">
              {notice.error}
            </p>
          ) : null}
          {!prepared && savedCheckouts.length > 0 ? (
            <section className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-5" aria-labelledby="saved-checkouts">
              <h2 id="saved-checkouts" className="font-bold">Saved EPS checkouts</h2>
              <ul className="mt-3 space-y-2">
                {savedCheckouts.map(({ order_id, payment_expires_at, requested_change, sales_orders }) => {
                  const cancelled = sales_orders.status === "cancelled";
                  const expired = hasEpsCheckoutExpired(payment_expires_at);
                  const status = requested_change === "edit" ? "Edit requested"
                    : cancelled ? "Cancelled" : expired ? "Checkout window ended" : null;
                  return (
                    <li key={order_id} className="space-y-2 border-t border-blue-200 py-3">
                      <div className="flex flex-wrap items-center gap-x-4">
                        <span className="text-sm font-semibold">{sales_orders.order_number}</span>
                        <span className="text-sm font-semibold">{money(sales_orders.total_amount, sales_orders.currency)}</span>
                        {status ? <span className="text-sm text-slate-700">{status}</span> : null}
                      </div>
                      <p className="text-sm text-slate-700">
                        {sales_orders.sales_order_items.map(item => `${Number(item.quantity)} × ${item.product_name_snapshot}`).join(" · ")}
                      </p>
                      <form action={manageEpsCheckoutAction.bind(null, order_id)} className="flex flex-wrap gap-2">
                        <Link href={`/account/orders/${order_id}/pay`} className="inline-flex min-h-11 items-center rounded-lg bg-blue-800 px-3 py-2 text-sm font-bold text-white">
                          {requested_change ? "View request" : cancelled ? "View checkout" : expired ? "Check payment" : "Continue checkout"}
                        </Link>
                        {!requested_change ? <SavedCheckoutActions orderNumber={sales_orders.order_number} /> : null}
                      </form>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {prepared && !unavailable && <section className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-950"><div>
            <h2 className="text-lg font-bold">Prepared for you by SEN</h2>
            <p className="mt-1 text-sm">Review the quantities and shipping address, then pay with EPS.
              {cartLines.length > shown.length ? " Your other cart items are saved separately." : ""}</p></div>
            <Link href="/cart" className="inline-block text-sm font-bold underline">View or edit full cart</Link>
          </section>}
          {unavailable ? <section role="alert" className="mt-6 rounded-2xl border bg-white p-6">
            <h2 className="text-lg font-bold">This order link is unavailable</h2>
            <p className="mt-1">Check that you signed in to the right account. The link may have expired, changed or already been used.</p>
            <Link href="/cart" className="mt-3 inline-block font-bold underline">Open my full cart</Link>
          </section> : shown.length ? (
            <CartCheckout key={prepared?.id ?? "cart"} prepared={Boolean(prepared)} billing={await checkoutBillingChoice(profile.id)}
              items={shown} updateAction={updateCartAction} checkoutAction={prepared ? checkoutOrderLinkAction.bind(null, prepared.id) : checkoutAction}
              addresses={addresses ?? []} email={profile.email ?? ""} phone={profile.phone ?? ""}
              eps={eps ? { testMode: eps.test_mode } : null} codEnabled={!prepared && codEnabled} operationId={crypto.randomUUID()}
              shippingForm={
                <form action={saveAddressAction.bind(null, "cart")} className="mt-5 space-y-3">
                  <h3 className="font-bold">Shipping address</h3>
                  {prepared && <input type="hidden" name="cart_order" value={prepared.id} />}
                  <QuickShippingFields {...shippingContact(profile)} />
                  <button className="w-full rounded-xl bg-slate-950 px-5 py-3 font-bold text-white">Save address</button>
                </form>
              } />
          ) : (
            <p className="mt-6 rounded-2xl border bg-white p-10 text-center">
              {savedCheckouts.length ? "Items from your EPS checkout are saved with the order above." : "Your cart is empty."}{" "}
              <Link href="/products" className="font-bold text-blue-700">Browse products</Link>
            </p>
          )}
        </Container>
      </main>
      <PublicFooter />
    </>
  );
}
