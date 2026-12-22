"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAnyPermission, requirePermission } from "@/lib/auth/permissions";
import { writeAuditLog } from "@/lib/audit/log";
import { captureMutationOutcome } from "@/lib/actions/mutation-outcome";
import { normalizeCurrencyCode } from "@/lib/currency/currencies";
import { assertCustomerVisibleToActor } from "@/lib/customers/visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { addressFromForm, jsonArray, optionalString, uuid } from "@/lib/orders/validation";
import { moneyFromForm, parseMoney, parseWholeNumber } from "@/lib/validation/numbers";

const orderTarget = (id: string | null, kind: "success" | "error", message: string) => `${id ? `/admin/orders/${id}` : "/admin/orders"}?${kind}=${encodeURIComponent(message)}`;
const safeMessage = (error: unknown, fallback: string) => error instanceof Error && /required|invalid|quantity|stock|serial|draft|confirmed|eligible|address|customer|price|currency|reservation|release|return|rma|physical/i.test(error.message) ? error.message : fallback;

export async function createOrderAction(form: FormData) {
  const { profile } = await requirePermission("orders.create");
  const outcome = await captureMutationOutcome(async () => {
    const customerId = uuid(form.get("customer_id"), "Customer"), warehouseId = uuid(form.get("warehouse_id"), "Warehouse"), addressId = String(form.get("address_id") ?? "").trim();
    await assertCustomerVisibleToActor(profile, customerId);
    const requestedAddress = addressId ? {} : addressFromForm(form);
    const items = jsonArray(form, "items").map((item, index) => ({
      ...item,
      quantity: parseWholeNumber(item.quantity, `Item ${index + 1} quantity`, { required: true, minimum: 1 }),
      unit_price: parseMoney(item.unit_price, `Item ${index + 1} unit price`, { required: true }),
    }));
    if (!items.length) throw new Error("At least one order item is required.");
    const db = createSupabaseAdminClient();
    const { data, error } = await db.rpc("create_sales_order", {
      ...(form.get("billing_identity") === "personal" ? { requested_personal_billing: true } : {}),
      actor_profile_id: profile.id, requested_customer_id: customerId, requested_address_id: addressId || null, requested_address: requestedAddress,
      requested_warehouse_id: warehouseId, requested_currency: normalizeCurrencyCode(form.get("currency") ?? "BDT"),
      requested_discount: moneyFromForm(form, "discount_amount", "Order discount") ?? 0, requested_shipping: moneyFromForm(form, "shipping_amount", "Shipping amount") ?? 0, requested_tax: moneyFromForm(form, "tax_amount", "Tax amount") ?? 0,
      requested_internal_notes: optionalString(form, "internal_notes", 2000), requested_customer_notes: optionalString(form, "customer_notes", 2000), requested_items: items,
    });
    if (error || !data) throw new Error(error?.message ?? "Unable to create order.");
    const orderId = String(data);
    await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.created", module: "orders", entityType: "sales_order", entityId: orderId, targetProfileId: customerId, description: "Customer order created.", newValues: { customer_id: customerId, item_count: items.length } });
    if (form.get("intent") === "confirm") {
      const confirmed = await db.rpc("confirm_sales_order", { actor_profile_id: profile.id, requested_order_id: orderId });
      if (confirmed.error) throw new Error(confirmed.error.message);
      await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.confirmed", module: "orders", entityType: "sales_order", entityId: orderId, description: "Order confirmed and inventory reserved." });
    }
    return {
      orderId,
      message: form.get("intent") === "confirm"
        ? "Order created and confirmed."
        : "Draft order created.",
    };
  });
  if (!outcome.ok) {
    console.error("Order creation failed", {
      message: outcome.error instanceof Error ? outcome.error.message : "Unknown",
    });
    redirect(orderTarget(null, "error", safeMessage(outcome.error, "Unable to create order.")));
  }
  revalidatePath("/admin/orders");
  redirect(orderTarget(outcome.value.orderId, "success", outcome.value.message));
}

export async function confirmOrderAction(orderId: string) {
  const { profile } = await requirePermission("orders.confirm"); const db = createSupabaseAdminClient();
  const { error } = await db.rpc("confirm_sales_order", { actor_profile_id: profile.id, requested_order_id: orderId });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to confirm order.")));
  const customerStatus = await db.rpc("set_customer_order_status", {
    actor_profile_id: profile.id,
    requested_order_id: orderId,
    requested_status: "confirmed",
    requested_note: null,
  });
  if (customerStatus.error) redirect(orderTarget(orderId, "error", "Order was confirmed, but the customer notification could not be created."));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.confirmed", module: "orders", entityType: "sales_order", entityId: orderId, description: "Order confirmed and inventory reserved." });
  revalidatePath(`/admin/orders/${orderId}`); redirect(orderTarget(orderId, "success", "Order confirmed and stock reserved."));
}

export async function updateCustomerOrderStatusAction(orderId: string, form: FormData) {
  const { profile } = await requirePermission("orders.confirm");
  const requestedStatus = String(form.get("customer_status") ?? "");
  if (!["confirmed", "preparing_delivery", "on_the_way", "delivered", "received"].includes(requestedStatus)) {
    redirect(orderTarget(orderId, "error", "Choose a valid order stage."));
  }
  const { error } = await createSupabaseAdminClient().rpc("set_customer_order_status", {
    actor_profile_id: profile.id,
    requested_order_id: orderId,
    requested_status: requestedStatus,
    requested_note: optionalString(form, "customer_note", 500),
  });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to update the customer order status.")));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.customer_status_updated", module: "orders", entityType: "sales_order", entityId: orderId, description: "Customer-facing order status updated.", newValues: { customer_status: requestedStatus } });
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath(`/account/orders/${orderId}`);
  revalidatePath("/account/notifications");
  redirect(orderTarget(orderId, "success", "Order progress updated and the customer was notified."));
}

export async function cancelOrderAction(orderId: string, form: FormData) {
  const { profile } = await requirePermission("orders.cancel"); const reason = optionalString(form, "reason", 1000) ?? "Cancelled by staff", db = createSupabaseAdminClient();
  const { error } = await db.rpc("cancel_sales_order", { actor_profile_id: profile.id, requested_order_id: orderId, requested_reason: reason });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to cancel order.")));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.cancelled", module: "orders", entityType: "sales_order", entityId: orderId, description: "Order cancelled and eligible reservations released.", newValues: { reason } });
  revalidatePath(`/admin/orders/${orderId}`); redirect(orderTarget(orderId, "success", "Order cancelled."));
}

export async function reactivateOrderAction(orderId: string, form: FormData) {
  const { profile } = await requirePermission("orders.confirm");
  const note = optionalString(form, "note", 1000) ?? "Cancelled order reactivated for review";
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("reactivate_cancelled_sales_order", { actor_profile_id: profile.id, requested_order_id: orderId, requested_note: note });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to reactivate order.")));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.reactivated", module: "orders", entityType: "sales_order", entityId: orderId, description: "Cancelled order reactivated as a draft.", newValues: { note } });
  revalidatePath(`/admin/orders/${orderId}`); revalidatePath("/admin/orders");
  redirect(orderTarget(orderId, "success", "Order reactivated as a draft. Review and confirm it to reserve stock again."));
}

export async function allocateSerialsAction(orderId: string, orderItemId: string, form: FormData) {
  const { profile } = await requireAnyPermission(["orders.allocate", "sales.allocate_serials"]); const serialIds = [...new Set(form.getAll("serial_id").map(String))], method = ["manual", "scan", "auto", "replacement"].includes(String(form.get("method"))) ? String(form.get("method")) : "manual", db = createSupabaseAdminClient();
  const { error } = await db.rpc("allocate_order_serials", { actor_profile_id: profile.id, requested_order_item_id: orderItemId, requested_serial_ids: serialIds, requested_method: method });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to allocate serials.")));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.serials_allocated", module: "orders", entityType: "sales_order_item", entityId: orderItemId, description: "Serialized units allocated to order item.", newValues: { serial_count: serialIds.length, method } });
  revalidatePath(`/admin/orders/${orderId}`); redirect(orderTarget(orderId, "success", `${serialIds.length} serial(s) allocated.`));
}

export async function autoAllocateSerialsAction(orderId: string, orderItemId: string) {
  const { profile } = await requireAnyPermission(["orders.allocate", "sales.allocate_serials"]); const db = createSupabaseAdminClient(); const { data, error } = await db.rpc("auto_allocate_order_serials", { actor_profile_id: profile.id, requested_order_item_id: orderItemId });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to auto-allocate serials.")));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.serials_auto_allocated", module: "orders", entityType: "sales_order_item", entityId: orderItemId, description: "Eligible serialized units were automatically allocated.", newValues: { count: data } });
  revalidatePath(`/admin/orders/${orderId}`); redirect(orderTarget(orderId, "success", `${data ?? 0} serial(s) auto-allocated.`));
}

export async function releaseAllocationAction(orderId: string, allocationId: string, form: FormData) {
  const { profile } = await requireAnyPermission(["orders.allocate", "sales.allocate_serials"]); const reason = optionalString(form, "reason", 1000) ?? "Released for replacement", db = createSupabaseAdminClient();
  const { error } = await db.rpc("release_order_serial_allocation", { actor_profile_id: profile.id, requested_allocation_id: allocationId, requested_reason: reason });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to release allocation.")));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.serial_released", module: "orders", entityType: "order_serial_allocation", entityId: allocationId, description: "Serial allocation released.", newValues: { reason } });
  revalidatePath(`/admin/orders/${orderId}`); redirect(orderTarget(orderId, "success", "Allocation released."));
}

export async function savePackingAction(orderId: string, form: FormData) {
  const { profile } = await requireAnyPermission(["orders.pack", "sales.edit"]); const db = createSupabaseAdminClient();
  let dimensions: Record<string, number> = {}; try { dimensions = JSON.parse(String(form.get("dimensions") ?? "{}")); } catch { redirect(orderTarget(orderId, "error", "Package dimensions are invalid.")); }
  const allocations = [...new Set(form.getAll("allocation_id").map(String))], nonserialized = jsonArray(form, "nonserialized_items");
  const { data, error } = await db.rpc("save_order_packing", { actor_profile_id: profile.id, requested_order_id: orderId, requested_package_reference: String(form.get("package_reference") ?? "").trim(), requested_allocation_ids: allocations, requested_nonserialized: nonserialized, requested_complete: form.get("complete") === "on", requested_weight: Number(form.get("weight") || 0) || null, requested_dimensions: dimensions, requested_notes: optionalString(form, "notes", 1000) });
  if (error) redirect(orderTarget(orderId, "error", safeMessage(new Error(error.message), "Unable to save packing.")));
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "order.packing_saved", module: "orders", entityType: "order_package", entityId: String(data), description: "Order package saved.", newValues: { allocation_count: allocations.length, complete: form.get("complete") === "on" } });
  revalidatePath(`/admin/orders/${orderId}`); redirect(orderTarget(orderId, "success", "Packing saved."));
}
