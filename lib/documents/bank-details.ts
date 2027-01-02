import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const documentBankSettingsKey = "sales_document_bank_details";

export const documentBankFields = [
  { name: "account_number", label: "Account number", maxLength: 40, required: true },
  { name: "account_name", label: "Account name", maxLength: 120, required: true },
  { name: "bank_name", label: "Bank name", maxLength: 120, required: true },
  { name: "branch_name", label: "Branch name", maxLength: 120, required: true },
  { name: "routing_number", label: "Routing number", maxLength: 32, required: false },
  { name: "swift_code", label: "SWIFT code", maxLength: 11, required: false },
] as const;

export type DocumentBankDetails = Record<(typeof documentBankFields)[number]["name"], string>;

export function parseDocumentBankDetails(value: unknown): DocumentBankDetails | null {
  if (!value || typeof value !== "object") return null;

  const fields = value as Record<string, unknown>;
  const details = {} as DocumentBankDetails;
  for (const { name, maxLength, required } of documentBankFields) {
    const entry = fields[name];
    if (entry != null && typeof entry !== "string") return null;
    const text = (entry ?? "").trim();
    if ((required && !text) || text.length > maxLength || /[\n\r]/.test(text)) return null;
    details[name] = name === "swift_code" ? text.toUpperCase() : text;
    if (details[name].length > maxLength) return null;
  }
  return details;
}

export async function readDocumentBankDetails() {
  const { data, error } = await createSupabaseAdminClient()
    .from("system_settings")
    .select("value")
    .eq("key", documentBankSettingsKey)
    .maybeSingle();

  if (error) console.error("Unable to read document bank details", { code: error.code });

  return { details: parseDocumentBankDetails(data?.value), unavailable: Boolean(error) };
}

// Sales for a separate issuer must never show SEN's receiving account.
export async function readSaleBankDetails(saleId: string) {
  const { data, error } = await createSupabaseAdminClient()
    .from("attara_receipts").select("order_id").eq("order_id", saleId).maybeSingle();
  if (error || data) return null;
  return readDocumentBankDetails();
}
