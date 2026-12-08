"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { maximumCatalogueQuotationLines, maximumCatalogueQuotationQuantity } from "@/lib/quotations/customer-catalogue-types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type QuoteLine = {
  product_id: string;
  variation_id: string | null;
  quantity: number;
  expected_price: number;
  currency: string;
};

function isQuoteLine(value: unknown): value is QuoteLine {
  if (typeof value !== "object" || !value) return false;
  const line = value as Partial<QuoteLine>;
  return typeof line.product_id === "string" && uuidPattern.test(line.product_id)
    && (line.variation_id === null || typeof line.variation_id === "string" && uuidPattern.test(line.variation_id))
    && typeof line.quantity === "number" && Number.isInteger(line.quantity)
    && line.quantity >= 1 && line.quantity <= maximumCatalogueQuotationQuantity
    && typeof line.expected_price === "number" && Number.isFinite(line.expected_price) && line.expected_price >= 0
    && typeof line.currency === "string" && /^[A-Z]{3}$/.test(line.currency);
}

export async function saveCustomerQuotation(
  quotationId: string,
  _state: { error?: string },
  formData: FormData,
): Promise<{ error?: string }> {
  const { profile } = await requireProfile(["customer", "admin"]);
  let lines: unknown;
  try {
    lines = JSON.parse(String(formData.get("lines") ?? ""));
  } catch {
    return { error: "Choose the products to include in your quotation." };
  }
  if (!uuidPattern.test(quotationId) || !Array.isArray(lines) || !lines.length
    || lines.length > maximumCatalogueQuotationLines || !lines.every(isQuoteLine)) {
    return { error: "Choose at least one product and enter valid whole-number quantities." };
  }
  const subject = String(formData.get("subject") ?? "").trim().slice(0, 200);
  const { data: saved, error } = await createSupabaseAdminClient().rpc("save_customer_catalogue_quotation", {
    requested_profile_id: profile.id,
    requested_quotation_id: quotationId,
    requested_subject: subject,
    requested_lines: lines,
  });
  if (!saved || error) {
    const message = error?.message ?? "";
    return { error: error?.code === "P0001" ? message : "Unable to save the quotation. Try again." };
  }
  revalidatePath("/account/quotations");
  redirect(`/account/quotations/${saved}`);
}
