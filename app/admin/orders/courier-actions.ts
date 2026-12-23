"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { parseSteadfastTracking, staffCourierStages } from "@/lib/orders/courier-tracking";
import { getAssignedDeliveryForEmployee } from "@/lib/orders/delivery-work";
import { bookAssignedParcel, reconcileParcel } from "@/lib/orders/steadfast-parcels";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function recordCourierUpdateAction(orderId: string, assignmentId: string | null, form: FormData) {
  const { profile } = await requireProfile(assignmentId ? ["employee"] : ["admin"]);
  const path = assignmentId ? `/employee/work/${assignmentId}` : `/admin/orders/${orderId}`;
  const failure = (message: string): never => redirect(`${path}?courier_error=${encodeURIComponent(message)}#courier-handoff`);
  if (assignmentId) {
    const task = await getAssignedDeliveryForEmployee(assignmentId, profile.id);
    if (task?.orderId !== orderId || task.cancelled) redirect("/employee/work");
  }

  const stage = String(form.get("stage") ?? "");
  const location = String(form.get("location") ?? "").trim();
  const tracking = stage ? null : parseSteadfastTracking(String(form.get("tracking") ?? ""));
  const consignmentId = String(form.get("consignment_id") ?? "").trim();
  if (!stage && (!tracking || (consignmentId && !/^[1-9]\d{0,23}$/.test(consignmentId)))) {
    failure("Enter the Steadfast tracking code or link and a valid consignment ID if available.");
  }
  if (stage && stage !== "handed_off" && (!staffCourierStages.some((option) => option === stage) || location.length > 120)) {
    failure("Select a delivery status and enter a short hub or area name.");
  }

  const { error } = await createSupabaseAdminClient().rpc("record_order_courier_update", {
    actor_id: profile.id,
    order_key: orderId,
    assignment_key: assignmentId,
    requested_code: tracking?.code ?? null,
    requested_path: tracking?.path ?? null,
    requested_consignment: consignmentId || null,
    requested_stage: stage || null,
    requested_location: location || null,
  });
  if (error) {
    const message = error.code === "23505" ? "This tracking code or consignment ID belongs to another order."
      : error.code === "22023" ? error.message
      : "The courier update could not be saved.";
    failure(message);
  }

  return showCourierResult(orderId, path, null);
}

export async function generateParcelAction(orderId: string, assignmentId: string, form: FormData) {
  const { profile } = await requireProfile(["employee"]);
  const error = await bookAssignedParcel(profile.id, assignmentId, orderId, String(form.get("weight_kg") ?? ""));
  return showCourierResult(orderId, `/employee/work/${assignmentId}`, error);
}

export async function linkExistingParcelAction(orderId: string, form: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const error = await reconcileParcel(profile.id, orderId, String(form.get("consignment_id") ?? "").trim(),
    String(form.get("tracking") ?? "").trim());
  return showCourierResult(orderId, `/admin/orders/${orderId}`, error);
}

function showCourierResult(orderId: string, path: string, error: string | null) {
  if (error) redirect(`${path}?courier_error=${encodeURIComponent(error)}#courier-handoff`);
  revalidatePath(`/account/orders/${orderId}`);
  revalidatePath("/account/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/employee/work");
  revalidatePath("/api/employee/inventory/work-counts");
  revalidatePath("/admin/work-scheduler");
  revalidatePath(path);
  redirect(`${path}?courier_saved=1#courier-handoff`);
}

export async function markCourierPackedAction(assignmentId: string) {
  const { profile } = await requireProfile(["employee"]);
  const { data, error } = await createSupabaseAdminClient().rpc("mark_delivery_packed", {
    actor_id: profile.id,
    assignment_key: assignmentId,
  });
  const path = `/employee/work/${assignmentId}`;
  if (error || !data) redirect(`${path}?packing_error=1#delivery-packing`);
  revalidatePath(`/account/orders/${data}`);
  revalidatePath(path);
  redirect(`${path}#delivery-packing`);
}
