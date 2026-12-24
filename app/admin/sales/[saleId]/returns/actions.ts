"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireSalesReturnAccess, salesReturnUuid } from "@/lib/sales/returns";

const quantityFormat = /^\d{1,10}(?:\.\d{1,4})?$/;
const amountFormat = /^\d{1,12}(?:\.\d{1,2})?$/;
const dateFormat = /^\d{4}-\d{2}-\d{2}$/;

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function finish(saleId: string, key: "success" | "error", message: string): never {
  const path = `/admin/sales/${saleId}/returns`;
  if (key === "success") {
    revalidatePath(path);
    revalidatePath(`/admin/sales/${saleId}`);
    revalidatePath("/admin/accounting");
    revalidatePath("/account");
    revalidatePath("/account/orders");
    revalidatePath(`/account/orders/${saleId}`);
    revalidatePath("/account/sales");
  }
  redirect(`${path}?${new URLSearchParams({ [key]: message })}`);
}

function actionError(error: { code: string; message: string }, fallback: string) {
  if (error.code === "P0001") return error.message;
  console.error(fallback, { code: error.code, message: error.message });
  return fallback;
}

export async function receiveSalesReturn(saleId: string, form: FormData) {
  const { db, profile } = await requireSalesReturnAccess(saleId);
  const invoiceId = field(form, "invoice_id");
  const operationId = field(form, "operation_id");
  const reason = field(form, "reason");
  const ids = form.getAll("line_id");
  if (!salesReturnUuid.test(invoiceId) || !salesReturnUuid.test(operationId) ||
    reason.length < 3 || reason.length > 500 || field(form, "received") !== "yes" ||
    ids.length === 0 || ids.length > 500) {
    finish(saleId, "error", "Enter a return reason and confirm that the products were received.");
  }

  const lines = [];
  for (const id of ids) {
    if (typeof id !== "string" || !salesReturnUuid.test(id)) finish(saleId, "error", "Select valid invoiced products.");
    const entered = field(form, `quantity:${id}`);
    if (!entered || Number(entered) === 0) continue;
    const disposition = field(form, `disposition:${id}`);
    const serials = form.getAll(`serial:${id}`).map(String).sort();
    if (!quantityFormat.test(entered) || !["sellable", "inspection"].includes(disposition) ||
      serials.some((serial) => !salesReturnUuid.test(serial))) {
      finish(saleId, "error", "Enter a valid quantity, condition and eligible serials for each product.");
    }
    lines.push({ order_item_id: id, quantity: Number(entered), disposition, serial_ids: serials });
  }
  if (!lines.length) finish(saleId, "error", "Enter a quantity for at least one returned product.");
  lines.sort((a, b) => a.order_item_id.localeCompare(b.order_item_id));

  const { error } = await db.rpc("receive_sales_return", {
    actor_key: profile.id,
    sale_key: saleId,
    invoice_key: invoiceId,
    operation_key: operationId,
    return_reason: reason,
    requested_lines: lines,
  });
  if (error) finish(saleId, "error", actionError(error, "Unable to receive this Sales Return."));
  finish(saleId, "success", "Return received and stock updated.");
}

export async function recordSalesReturnRefund(saleId: string, returnId: string, form: FormData) {
  const { db, profile, canRecordRefund } = await requireSalesReturnAccess(saleId);
  if (!canRecordRefund || !salesReturnUuid.test(returnId)) notFound();
  const { data: returned, error: lookupError } = await db.from("sales_returns").select("id")
    .eq("id", returnId).eq("order_id", saleId).maybeSingle();
  if (lookupError) throw new Error("Unable to verify this Sales Return.");
  if (!returned) notFound();

  const operationId = field(form, "operation_id");
  const amount = field(form, "amount");
  const channel = field(form, "channel");
  const date = field(form, "date");
  const reference = field(form, "reference");
  if (!salesReturnUuid.test(operationId) || !amountFormat.test(amount) || Number(amount) <= 0 ||
    !dateFormat.test(date) || !["cash", "bank", "mfs"].includes(channel) || reference.length > 150 ||
    (channel !== "cash" && !reference) || field(form, "paid") !== "yes") {
    finish(saleId, "error", "Enter the refund details and confirm that you paid the customer.");
  }

  const { error } = await db.rpc("record_sales_return_refund", {
    actor_key: profile.id,
    return_key: returnId,
    operation_key: operationId,
    paid_amount: Number(amount),
    paid_channel: channel,
    paid_reference: reference,
    paid_date: date,
  });
  if (error) finish(saleId, "error", actionError(error, "Unable to post this refund to Quick Cashbook."));
  finish(saleId, "success", "Paid refund recorded in your Quick Cashbook.");
}
