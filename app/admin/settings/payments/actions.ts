"use server";import { revalidatePath } from "next/cache";import { redirect } from "next/navigation";import { requireProfile } from "@/lib/auth/session";import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditLog } from "@/lib/audit/log";
import { documentBankFields, documentBankSettingsKey, parseDocumentBankDetails } from "@/lib/documents/bank-details";

export async function saveDocumentBankDetailsAction(form: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const path = "/admin/settings/payments";
  const details = parseDocumentBankDetails(
    Object.fromEntries(documentBankFields.map(({ name }) => [name, form.get(name)])),
  );
  if (!details) {
    redirect(`${path}?error=${encodeURIComponent("Enter valid bank and account details.")}`);
  }

  const { error } = await createSupabaseAdminClient().from("system_settings").upsert({
    key: documentBankSettingsKey,
    value: details,
    updated_by: profile.id,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("Unable to save document bank details", { code: error.code });
    redirect(`${path}?error=${encodeURIComponent("Unable to save document bank details.")}`);
  }

  await writeAuditLog({
    actorId: profile.id,
    actorRole: profile.role,
    action: "settings.document_bank_details_updated",
    module: "settings",
    entityType: "system_setting",
    entityId: documentBankSettingsKey,
    description: "The default SEN account for quotations, sales and invoices was updated.",
  });

  revalidatePath(path);
  redirect(`${path}?success=${encodeURIComponent("Default bank account saved. Reopen documents to see the update.")}`);
}
export async function saveGatewayAction(id:string,form:FormData){await requireProfile(["admin"]);const db=createSupabaseAdminClient(),checkoutPath=String(form.get("checkout_path")??"").trim().slice(0,200);const{error}=await db.from("payment_gateways").update({enabled:form.get("enabled")==="on",test_mode:form.get("test_mode")==="on",display_order:Math.max(0,Number(form.get("display_order")??0)),public_config:{description:String(form.get("description")??"").slice(0,300),checkout_path:checkoutPath},updated_at:new Date().toISOString()}).eq("id",id);if(error)redirect("/admin/settings/payments?error=Unable%20to%20save%20gateway.");revalidatePath("/admin/settings/payments");redirect("/admin/settings/payments?success=Gateway%20saved.");}
