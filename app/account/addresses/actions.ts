"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { quickShippingAddress, shippingContact } from "@/lib/orders/quick-shipping";
import { orderCartPath } from "@/lib/whatsapp/cart-link";
import { uuid } from "@/lib/orders/validation";

const target = (kind: "success" | "error", message: string) => `/account/addresses?${kind}=${encodeURIComponent(message)}`;

export async function saveAddressAction(destination: "addresses" | "cart", form: FormData) {
  const { profile } = await requireProfile(["customer", "admin"]);
  const db = createSupabaseAdminClient();
  const order = destination === "cart" ? orderCartPath(form.get("cart_order")) : null;
  const path = order ? order + "&" : destination === "cart" ? "/cart?" : "/account/addresses?";
  let address;
  try {
    address = quickShippingAddress(form, shippingContact(profile));
  } catch (error) {
    redirect(`${path}error=${encodeURIComponent(error instanceof Error ? error.message : "Unable to save address.")}`);
  }
  const { error } = await db.from("customer_addresses").insert({
    ...address,
    profile_id: profile.id,
    created_by: profile.id,
    updated_by: profile.id,
  });
  if (error) redirect(`${path}error=Unable%20to%20save%20address.`);
  revalidatePath("/account/addresses");
  revalidatePath("/account");
  revalidatePath("/cart");
  redirect(`${path}success=Address%20added.`);
}

export async function deleteAddressAction(form: FormData) {
  const { profile } = await requireProfile(["customer", "admin"]); const id = uuid(form.get("id"), "Address"), db = createSupabaseAdminClient();
  const { data: used } = await db.from("sales_orders").select("id").eq("shipping_address_id", id).limit(1); if (used?.length) redirect(target("error", "This address is referenced by an order. Keep it for history or add a new address."));
  const { error } = await db.from("customer_addresses").delete().eq("id", id).eq("profile_id", profile.id); if (error) redirect(target("error", "Unable to delete address."));
  revalidatePath("/account/addresses"); revalidatePath("/account"); redirect(target("success", "Address deleted."));
}
