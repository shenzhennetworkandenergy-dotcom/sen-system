"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireProfile } from "@/lib/auth/session";
import { isAccountPortal } from "@/lib/auth/portals";
import { changedCustomerAddressFields, customerAddressEditFields, rejectUnexpectedCustomerFields } from "@/lib/customers/edit";
import { billingFields, billingInputName, readBillingIdentity } from "@/lib/customers/billing";
import { customerBilling } from "@/lib/customers/billing-server";
import { addressFromForm, uuid } from "@/lib/orders/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const editPath = (customerId: string) => `/admin/users/${customerId}/edit`;
const failure = (customerId: string, message: string) => `${editPath(customerId)}?error=${encodeURIComponent(message)}`;

export async function saveUserProfileAction(profileId: string, form: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const id = uuid(profileId, "Profile");
  const db = createSupabaseAdminClient();
  const { data: target, error: lookupError } = await db.from("profiles").select("id,role,updated_at").eq("id", id).is("archived_at", null).maybeSingle();
  if (lookupError || !target || !isAccountPortal(target.role)) redirect(failure(id, "This account could not be verified."));
  const record = await customerBilling(id);
  try {
    const dual = form.get("keep_personal") === "on";
    const allowed = ["revision", "keep_personal", "retire_personal",
      ...billingFields(false).map(key => billingInputName(key, false)),
      ...(dual ? billingFields(true).map(key => billingInputName(key, true)) : [])];
    rejectUnexpectedCustomerFields(form.keys(), allowed);
    const main = readBillingIdentity(form, false);
    const personal = dual ? readBillingIdentity(form, true) : null;
    if (record.main.phone && !main.phone) throw new Error("Enter a phone number.");
    if (personal && !main.company_name) throw new Error("Add a company before enabling personal purchases.");
    if (record.personal && !personal && form.get("retire_personal") !== "on") throw new Error("Confirm the change to personal billing.");
    if (form.get("revision") !== String(record.revision)) throw new Error("The billing details have changed. Refresh before saving.");
    const { error } = await db.rpc("admin_save_billing_identity", {
      actor_id: profile.id, target_id: id, expected_role: target.role, expected_revision: record.revision,
      expected_updated_at: target.updated_at, main_details: main, personal_details: personal,
    });
    if (error) throw new Error(error.message.includes("Profile changed") ? "The profile has changed. Refresh before saving." : "Unable to save billing information.");
  } catch (error) {
    redirect(failure(id, error instanceof Error ? error.message : "Invalid billing information."));
  }
  revalidatePath("/admin/sales/new");
  revalidatePath(`/admin/users/${id}`);
  revalidatePath("/admin/users");
  redirect(`/admin/users/${id}?success=${encodeURIComponent(target.role === "customer" ? "Customer information updated." : "Profile information updated.")}`);
}

export async function saveCustomerAddressAction(customerId: string, addressId: string, form: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const id = uuid(customerId, "Customer");
  const address = uuid(addressId, "Address");
  const db = createSupabaseAdminClient();
  const [{ data: customer, error: customerError }, { data: existing, error: addressError }] = await Promise.all([
    db.from("profiles").select("id,role").eq("id", id).is("archived_at", null).maybeSingle(),
    db.from("customer_addresses").select("*").eq("id", address).eq("profile_id", id).maybeSingle(),
  ]);
  if (customerError || !customer || !isAccountPortal(customer.role) || addressError || !existing) redirect(failure(id, "This customer address could not be verified."));
  let patch: Record<string, string | null> = {};
  try {
    rejectUnexpectedCustomerFields(form.keys(), customerAddressEditFields);
    const normalized = addressFromForm(form);
    if (!/^[A-Z]{2}$/.test(normalized.country_code)) throw new Error("Country code must contain two letters.");
    patch = changedCustomerAddressFields(existing, normalized);
  } catch (error) {
    redirect(failure(id, error instanceof Error ? error.message : "Invalid address information."));
  }
  if (Object.keys(patch).length) {
    const { data, error } = await db.from("customer_addresses").update({ ...patch, updated_by: profile.id, updated_at: new Date().toISOString() }).eq("id", address).eq("profile_id", id).select("id").maybeSingle();
    if (error || !data) {
      console.error("Admin customer address update failed", { code: error?.code, message: error?.message });
      redirect(failure(id, "Unable to save this address."));
    }
  }
  revalidatePath(`/admin/users/${id}`);
  revalidatePath("/admin/users");
  redirect(`/admin/users/${id}?success=${encodeURIComponent("Customer address updated.")}`);
}
