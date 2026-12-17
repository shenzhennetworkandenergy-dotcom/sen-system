import "server-only";

import { randomInt } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { parseSteadfastTracking } from "./courier-tracking";
import { getOrderCourierDelivery } from "./courier-tracking-data";
import { parcelFields, parseKilograms, readBooking, requestParcel, type ParcelSnapshot } from "./steadfast-booking";
import { steadfastConsignmentId } from "./steadfast-events";

export function bookingMode() {
  const mode = process.env.STEADFAST_BOOKING_MODE;
  if (mode === "demo" && process.env.NODE_ENV === "development" &&
      /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) return "demo";
  if (mode === "live" && process.env.NODE_ENV === "production" &&
      process.env.STEADFAST_API_KEY && process.env.STEADFAST_SECRET_KEY) return "live";
  return "off";
}

export async function assignedParcel(actor: string, assignment: string) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(assignment)) return null;
  const { data, error } = await createSupabaseAdminClient().rpc("steadfast_parcel_details", {
    actor_id: actor, assignment_key: assignment,
  });
  if (error) throw new Error("Parcel details unavailable.");
  return data as ParcelSnapshot | null;
}

export async function findBooking(orderId: string) {
  const { data, error } = await createSupabaseAdminClient().from("steadfast_bookings")
    .select("attempt_id,requested_at,completed_at,weight_kg,parcel,is_demo")
    .eq("order_id", orderId).maybeSingle();
  if (error) throw new Error("Unable to check the parcel booking.");
  if (!data) return null;
  const booking = data as { attempt_id: string; requested_at: string; completed_at: string | null;
    weight_kg: number; parcel: ParcelSnapshot; is_demo: boolean };
  return { ...booking, readyForReview: Date.now() - Date.parse(booking.requested_at) >= 120_000 };
}

export async function getAssignedLabel(actor: string, assignment: string) {
  const current = await assignedParcel(actor, assignment);
  if (!current) return null;
  const [booking, delivery] = await Promise.all([findBooking(current.orderId), getOrderCourierDelivery(current.orderId)]);
  if (!booking?.completed_at || !delivery?.consignment_id) return null;
  return { parcel: booking.parcel, weight: booking.weight_kg, demo: booking.is_demo,
    consignment: delivery.consignment_id, tracking: delivery.tracking_code };
}

const uncertain = "Booking not confirmed. Check this invoice in Steadfast before taking further action. Do not rebook.";

export async function bookAssignedParcel(actor: string, assignment: string, order: string, kg: string) {
  const mode = bookingMode();
  if (mode === "off") return "Automatic booking is disabled.";
  const weight = parseKilograms(kg);
  if (!weight) return "Enter the measured parcel weight in kg, with up to three decimal places.";
  const parcel = await assignedParcel(actor, assignment);
  if (!parcel?.pending || parcel.orderId !== order) return "Refresh this work assignment and check your access.";
  const fields = parcelFields(parcel);
  if (!fields) return "Check the invoice, recipient, mobile number, address and items before booking.";
  const db = createSupabaseAdminClient();
  const { data: token, error } = await db.rpc("reserve_steadfast_parcel", {
    actor_id: actor, assignment_key: assignment, order_key: order,
    expected_parcel: parcel, parcel_weight: weight, demo: mode === "demo",
  });
  if (error || !token) return error?.code === "23505" ? "A booking already exists. Refresh to check its status."
    : "Could not reserve this invoice. Check the assignment, payment and Stock Out.";

  const result = mode === "demo" ? readBooking({ status: 200, consignment: {
    ...fields, consignment_id: randomInt(900000000, 1000000000), tracking_code: "DEMO" + randomInt(1000000, 10000000),
  } }, fields.invoice) : await requestParcel(fields, weight, {
    apiKey: process.env.STEADFAST_API_KEY!, secret: process.env.STEADFAST_SECRET_KEY!,
  });

  if (result.status === "uncertain") return uncertain;
  const { error: saveError } = await db.rpc("finish_steadfast_parcel", {
    order_key: order, attempt_key: token,
    carrier_id: result.status === "booked" ? result.id : null,
    carrier_code: result.status === "booked" ? result.code : null,
    carrier_path: result.status === "booked" ? result.path : null,
    rejected: result.status === "rejected",
  });
  if (saveError) return uncertain;
  return result.status === "booked" ? null : "Steadfast rejected the request. Check merchant access and delivery details.";
}

export async function reconcileParcel(admin: string, order: string, id: string, code: string) {
  const tracking = parseSteadfastTracking(code);
  const booking = await findBooking(order);
  if (!booking || booking.completed_at || !tracking || !steadfastConsignmentId(id)) {
    return "Check the pending invoice, consignment ID and tracking code.";
  }
  const { error } = await createSupabaseAdminClient().rpc("finish_steadfast_parcel", {
    order_key: order, attempt_key: booking.attempt_id, reviewer: admin,
    carrier_id: id, carrier_code: tracking.code, carrier_path: tracking.path,
  });
  return error ? "Could not link the parcel. Check the invoice and wait two minutes after booking." : null;
}
