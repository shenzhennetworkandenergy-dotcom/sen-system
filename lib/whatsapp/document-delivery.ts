import "server-only";

import { getEffectivePermissions } from "@/lib/auth/permissions";
import type { Profile } from "@/lib/auth/session";
import { assertCustomerVisibleToActor } from "@/lib/customers/visibility";
import { payrollVoucherNumber } from "@/lib/hr/payroll-voucher";
import { canOpenQuotationDocument, resolveQuotationViewScope } from "@/lib/quotations/access-policy";
import { moneyReceiptNumber } from "@/lib/sales/payment-receipt";
import { canAccessSaleUnderScope, resolveSalesVisibilityScope } from "@/lib/sales/visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { whatsappDirectory } from "./directory";
import { shareableQuotationStatuses, type WhatsappDocument } from "./document-link";
import { canSendCompanyWhatsapp, normalizeRecipient } from "./messages";

type SaleRecipient = { customer_profile_id: string | null; created_by: string; status: string };

export async function whatsappDocumentRecipient(actor: Profile, document: WhatsappDocument, phoneId: string) {
  const permissions = actor.role === "admin" ? new Set<string>() : await getEffectivePermissions(actor.id);
  if (!canSendCompanyWhatsapp(actor, permissions)) return null;
  const db = createSupabaseAdminClient();
  if (document.kind === "payroll_voucher") {
    if (actor.role !== "admin") return null;
    const { data, error } = await db.rpc("payroll_voucher_whatsapp_recipient", { requested_payroll_id: document.id }).maybeSingle<{
      profile_id: string; recipient: string; full_name: string; period_end: string; status: string;
    }>();
    if (error) throw error;
    return data ? { recipient: data.recipient, customerId: data.profile_id, name: data.full_name,
      reference: payrollVoucherNumber(data.period_end, document.id), draft: data.status === "draft" } : null;
  }
  let reference: string;
  let customerId: string;
  let draft = false;
  if (document.kind === "quotation") {
    if (!canOpenQuotationDocument(actor.role, permissions)) return null;
    let query = db.from("quotation_requests").select("profile_id,reference,status")
      .eq("id", document.id).in("status", shareableQuotationStatuses);
    if (resolveQuotationViewScope(actor.role, permissions) === "own") query = query.eq("created_by", actor.id);
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    if (!data?.profile_id) return null;
    reference = data.reference;
    customerId = data.profile_id;
    draft = data.status === "draft";
  } else {
    const scope = resolveSalesVisibilityScope({ role: actor.role, status: actor.status, profileId: actor.id, permissions });
    if (scope.kind === "none") return null;
    if (document.kind === "draft_invoice") {
      const { data: sale, error } = await db.from("sales_orders").select("order_number,customer_profile_id,created_by")
        .eq("id", document.id).eq("status", "draft").maybeSingle();
      if (error) throw error;
      if (!sale?.customer_profile_id || !canAccessSaleUnderScope(scope, sale.created_by)) return null;
      reference = sale.order_number;
      customerId = sale.customer_profile_id;
      draft = true;
    } else if (document.kind === "money_receipt") {
      const { data, error } = await db.from("sale_payments")
        .select("payment_date,sale:sales_orders!inner(customer_profile_id,created_by,status)")
        .eq("id", document.id).eq("status", "received").maybeSingle();
      if (error) throw error;
      const sale = data?.sale as unknown as SaleRecipient | null;
      if (!data || !sale?.customer_profile_id || !canAccessSaleUnderScope(scope, sale.created_by)) return null;
      reference = moneyReceiptNumber(data.payment_date, document.id);
      customerId = sale.customer_profile_id;
    } else {
      const { data, error } = await db.from("sale_documents")
        .select("document_number,sale:sales_orders!inner(customer_profile_id,created_by,status)")
        .eq("id", document.id).eq("document_type", document.kind).eq("status", "generated").maybeSingle();
      if (error) throw error;
      const sale = data?.sale as unknown as SaleRecipient | null;
      if (!data || !sale?.customer_profile_id || sale.status === "cancelled" || !canAccessSaleUnderScope(scope, sale.created_by)) return null;
      reference = data.document_number;
      customerId = sale.customer_profile_id;
    }
  }

  if (!(await assertCustomerVisibleToActor(actor, customerId).then(() => true, () => false))) return null;
  const { data: customer, error } = await db.from("profiles").select("phone,full_name,company_name")
    .eq("id", customerId).eq("role", "customer").eq("status", "active").is("archived_at", null).maybeSingle();
  if (error) throw error;
  if (!customer?.phone) return null;
  let recipient: string;
  try { recipient = normalizeRecipient(customer.phone); } catch { return null; }
  const [contact] = await whatsappDirectory(phoneId, null, { recipient });
  if (contact?.customer_profile_id !== customerId || contact.ambiguous) return null;
  return { recipient, customerId, reference, draft, name: customer.full_name || customer.company_name || "Customer" };
}
