import type { CourierStage } from "./courier-tracking";

export type SteadfastEvent = {
  occurred_at: string;
  message: string;
  provider_status: string;
};

const states: Partial<Record<string, CourierStage>> = {
  delivered: "delivered",
  returned: "returned",
  cancelled_return_received: "returned",
  hold: "on_hold",
  on_hold: "on_hold",
  in_transit: "in_transit",
  out_for_delivery: "out_for_delivery",
  picked_up: "in_transit",
  partial_delivered_return_proccessing: "partial_delivery",
  partial_delivered_return_rider_assigned: "partial_delivery",
  partial_delivered_return_received: "partial_delivery",
  partial_delivered: "partial_delivery",
  partial_delivered_approval_pending: "partial_delivery",
  cancelled: "courier_cancelled",
  cancelled_approval_pending: "courier_cancelled",
  exceptional: "on_hold",
  delivered_approval_pending: "delivery_pending",
};

export function steadfastStage(status: string) {
  const normalized = normalizeStatus(status);
  return Object.hasOwn(states, normalized) ? states[normalized] : undefined;
}

function normalizeStatus(input: unknown) {
  return typeof input === "string" ? input.trim().toLowerCase().replace(/[\s-]+/g, "_").slice(0, 64) : "";
}

// Only explicit, whole carrier phrases may mark a shipment delivered.
// "Received at" is a hub scan and "attempt failed" is never proof of delivery.
export function steadfastScanStage(message: string): CourierStage | undefined {
  if (/^(?:(?:consignment|parcel) (?:has been )?(?:marked as )?|status has been updated as )?delivered(?: by (?:the )?rider)?[.!]?$/i.test(message)) return "delivered";
  if (/^(?:delivery attempt failed|failed delivery attempt|delivery rescheduled)\b/i.test(message)) return "on_hold";
  if (/^(?:assigned to (?:a )?rider|(?:consignment |parcel )?out for delivery)\b/i.test(message)) return "out_for_delivery";
  if (/\b(?:in transit|picked up|received at|arrived at|sent to)\b/i.test(message)) return "in_transit";
}

export function eventStage(event: SteadfastEvent) {
  return steadfastStage(event.provider_status) ?? steadfastScanStage(event.message);
}

export function latestSteadfastStage(events: SteadfastEvent[], snapshot = "", checkedAt = ""): CourierStage | undefined {
  // Plain transit updates (including late duplicate scans) cannot undo a final decision.
  const fixed = (stage?: CourierStage) => stage && !["in_transit", "out_for_delivery", "on_hold"].includes(stage);
  const formal = events.find(e => fixed(steadfastStage(e.provider_status)));
  const result = steadfastStage(snapshot);
  const final = events.find(e => eventStage(e) === "delivered");
  if (formal && (!final || Date.parse(formal.occurred_at) >= Date.parse(final.occurred_at))) {
    const stage = steadfastStage(formal.provider_status);
    if (stage === "delivery_pending" && result === "delivered" && Date.parse(checkedAt) > Date.parse(formal.occurred_at)) return result;
    return stage;
  }
  if (final) return "delivered";
  if (fixed(result)) return result;
  for (const event of events) {
    const stage = eventStage(event);
    if (stage) return stage;
  }
  return result;
}

export function checkpointTitle(event: SteadfastEvent) {
  const message = event.message;
  if (/^(?:consignment|parcel) (?:has been )?created\b/i.test(message)) return "Parcel entered";
  if (/^(?:status has been updated as pending|approved)\b/i.test(message)) return "Approved · Awaiting pickup";
  if (/^delivery attempt failed|^failed delivery attempt/i.test(message)) return "Delivery attempt unsuccessful";
  if (/^assigned to (?:a )?rider/i.test(message)) return "Assigned to rider";
  if (/\bsent to\b/i.test(message)) return "Dispatched";
  if (/\b(received|arrived) at\b/i.test(message)) return "Received at hub";
  return "";
}

export function steadfastStatusLabel(status: string) {
  switch (status) {
    case "in_review": return "Booking under review";
    case "pending": return "Awaiting delivery";
    case "unknown":
    case "unknown_approval_pending": return "Delivery status being checked";
    default: return "";
  }
}

export function steadfastTimestamp(input: unknown) {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?$/.test(value)) return null;
  const timestamp = Date.parse(value.replace(" ", "T") + (/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? "" : "+06:00"));
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function object(input: unknown): Record<string, unknown> {
  return input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
}

export function publicTrackingMessage(input: unknown) {
  if (typeof input !== "string") return "";
  return input
    .replace(/\brider[’']?s?\s+note\s*:[\s\S]*$/i, "")
    .replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "")
    .replace(/(?:\+?88[\s-]?)?01[3-9](?:[\s-]?\d){8}/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 320);
}

export function steadfastConsignmentId(input: unknown) {
  const value = typeof input === "number" && Number.isSafeInteger(input) ? String(input) : input;
  return typeof value === "string" && /^[1-9][0-9]{0,23}$/.test(value) ? value : null;
}

export function parseSteadfastWebhook(input: unknown) {
  const event = object(input);
  const status = typeof event.status === "string" ? normalizeStatus(event.status) : normalizeStatus(event.delivery_status);
  const kind = event.notification_type ?? (status && event.consignment_id ? "delivery_status" : null);
  if (kind !== "delivery_status" && kind !== "tracking_update") return "ignored";
  const consignment = steadfastConsignmentId(event.consignment_id);
  const invoice = typeof event.invoice === "string" ? event.invoice.trim() : "";
  const time = steadfastTimestamp(event.updated_at ?? event.created_at);
  const message = publicTrackingMessage(event.tracking_message);
  if (!consignment || !invoice || invoice.length > 100 || !time || (kind === "delivery_status" ? !status : !message)) return null;
  return { kind, consignment, invoice, time, status: kind === "delivery_status" || steadfastStage(status) ? status : "", message };
}

export function parseSteadfastHistory(input: unknown, consignment: string | null): SteadfastEvent[] {
  const data = object(input);
  if (!Array.isArray(data.tracking)) return [];
  const events: SteadfastEvent[] = [];
  for (const input of data.tracking) {
    const row = object(input);
    const id = steadfastConsignmentId(row.consignment_id);
    if (!id || id !== consignment) return [];
    const time = steadfastTimestamp(row.created_at);
    const message = publicTrackingMessage(row.text ?? row.tracking_message);
    if (message && time) events.push({ occurred_at: time, message, provider_status: normalizeStatus(row.delivery_status) });
  }
  return events;
}

export function mergeSteadfastEvents(webhooks: SteadfastEvent[], history: SteadfastEvent[]) {
  const unique = new Map<string, SteadfastEvent>();
  for (const event of [...history, ...webhooks]) {
    const key = JSON.stringify([Date.parse(event.occurred_at), event.message || event.provider_status]);
    if (event.provider_status || !unique.has(key)) unique.set(key, event);
  }
  const values = [...unique.values()].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  // A bare status and the rider scan can arrive in either order for the same second.
  const paired = new Map<string, SteadfastEvent>();
  function key(e: SteadfastEvent) {
    return Math.floor(Date.parse(e.occurred_at) / 1000) + ":" + eventStage(e);
  }
  const detailed = new Set(values.filter(e => e.message && eventStage(e)).map(key));
  for (const event of values) {
    if (!event.message && eventStage(event) && detailed.has(key(event))) paired.set(key(event), event);
  }
  return values.flatMap(event => {
    const status = paired.get(key(event));
    if (!status) return [event];
    if (!event.message) return [];
    return [{ ...event, provider_status: status.provider_status }];
  });
}


export function parseSteadfastStatus(input: unknown, consignment: string | null, code: string) {
  const data = object(input);
  if (data.status !== 200 || (data.consignment_id != null && steadfastConsignmentId(data.consignment_id) !== consignment)
    || (data.tracking_code != null && data.tracking_code !== code)) return "";
  const value = normalizeStatus(data.delivery_status);
  return steadfastStage(value) || steadfastStatusLabel(value) ? value : "";
}
