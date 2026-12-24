import "server-only";
import {brandRequest,category} from "@/lib/attara/access";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/session";
import { isValidCheckoutPhone } from "@/lib/orders/checkout-contact";
import { checkoutErrorMessage } from "@/lib/orders/checkout-errors";
import { epsProductResumePath, readEpsProductSelection } from "@/lib/orders/eps-product-checkout";
import { quickShippingAddress, shippingContact } from "@/lib/orders/quick-shipping";
import { uuid } from "@/lib/orders/validation";
import { bdtAmount } from "@/lib/payments/eps";
import { availableEpsGateway, findOpenProductEpsCheckout, startEpsPayment } from "@/lib/payments/eps-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type EpsProductCheckoutState = { error?: string; checkoutUrl?: string };

export async function runProductCheckout(
  product: { id: string; slug: string },
  form: FormData,
): Promise<EpsProductCheckoutState & {redirectTo?:string}> {
  const selection = readEpsProductSelection(form.get("quantity"), form.get("variation_id"));
  if (!selection) return { error: "Choose a valid configuration and quantity." };

  const { user, profile } = await getCurrentProfile();
  if (!user) {
    const next = epsProductResumePath(product.slug, selection);
    return {redirectTo:`/login?${new URLSearchParams({ next })}`};
  }
  if (!profile || profile.status !== "active" || profile.archived_at || !["customer", "admin"].includes(profile.role)) {
    return { error: "Sign in with an active customer account to order online." };
  }
  const gateway=await availableEpsGateway();
  if (await brandRequest()) {
    if(!gateway?.test_mode)return {error:"EPS sandbox is unavailable. No payment was made."};
    const {data:row}=await createSupabaseAdminClient().from("products").select("id")
      .eq("id",product.id).eq("slug",product.slug).eq("business_category_id",(await category()).id)
      .eq("status","active").eq("public_catalogue_visible",true).maybeSingle();
    if(!row)return {error:"Product unavailable."};
  }
  if (!gateway) return { error: "Online payment is temporarily unavailable." };

  const email = String(form.get("billing_email") ?? "").trim().toLowerCase();
  let phone = String(form.get("billing_phone") ?? "").trim();
  if (email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) return { error: "Enter a valid billing email." };

  let operationId: string;
  let expectedTotal: string;
  let addressId: string | null = null;
  let newAddress: ReturnType<typeof quickShippingAddress> | null = null;
  try {
    operationId = uuid(form.get("operation_id"), "Checkout request");
    expectedTotal = bdtAmount(form.get("expected_total"));
    if (form.get("address_id") === "new") {
      newAddress = quickShippingAddress(form, shippingContact(profile));
      phone = newAddress.phone;
    } else {
      addressId = uuid(form.get("address_id"), "Shipping address");
    }
  } catch {
    return { error: "Review the amount and complete the delivery details before paying." };
  }
  if (phone.length > 40 || !isValidCheckoutPhone(phone)) return { error: "Enter a valid contact phone number with its country code if needed." };

  const personal = form.get("billing_identity") === "personal";
  const fingerprint = createHash("sha256").update(JSON.stringify([
    "product", profile.id, product.id, selection.variationId, selection.quantity, addressId, newAddress, email, phone, expectedTotal, ...(personal ? ["personal"] : []),
  ])).digest("hex");
  const { data: newOrderId, error } = await createSupabaseAdminClient().rpc("customer_checkout_product_eps", {
    actor_profile_id: profile.id,
    requested_address_id: addressId,
    requested_email: email || null,
    requested_phone: phone,
    requested_operation_id: operationId,
    requested_fingerprint: fingerprint,
    requested_expected_total: expectedTotal,
    requested_product_id: product.id,
    requested_variation_id: selection.variationId,
    requested_quantity: selection.quantity,
    requested_new_address: newAddress,
    ...(personal ? { requested_personal_billing: true } : {}),
  });
  let orderId = newOrderId;
  if (error?.code === "P0001" && error.message.startsWith("An EPS payment for this product is already open")) {
    // The database serializes submissions, so parallel clicks still converge on one order.
    const existing = await findOpenProductEpsCheckout(profile.id, product.id, selection.variationId);
    if (!existing) return {redirectTo:"/account/orders"};
    const payPath = `/account/orders/${existing.order_id}/pay`;
    if (existing.expired) {
      return {redirectTo:`${payPath}?from=powersemi-expired`};
    }
    if (existing.fingerprint !== fingerprint ||
        Number(existing.total_amount) !== Number(expectedTotal) ||
        Number(existing.quantity) !== selection.quantity) {
      return {redirectTo:`${payPath}?from=powersemi-selection`};
    }
    orderId = existing.order_id;
  } else if (error || !orderId) {
    return { error: checkoutErrorMessage(error) };
  }

  revalidatePath("/cart");
  revalidatePath("/account/orders");
  let checkoutUrl: string;
  try {
    checkoutUrl = await startEpsPayment(orderId, profile.id);
  } catch {
    return {redirectTo:`/account/orders/${orderId}/pay?error=${encodeURIComponent("Could not open EPS. Check your payment status or return the item to your cart.")}`};
  }
  if (form.get("show_gateway_progress") === "1") return { checkoutUrl };
  return {redirectTo:checkoutUrl};
}
