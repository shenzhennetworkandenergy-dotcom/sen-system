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
  partial_delivered: "partial_delivery",
  partial_delivered_approval_pending: "partial_delivery",
  cancelled: "courier_cancelled",
  cancelled_approval_pending: "courier_cancelled",
  exceptional: "on_hold",
  delivered_approval_pending: "delivery_pending",
};

export function steadfastStage(status: string) {
  return Object.hasOwn(states, status) ? states[status] : undefined;
}

export function steadfastScanStage(message: string) {
  if (/\bout for delivery\b/i.test(message)) return "out_for_delivery";
  if (/\b(?:in transit|picked up|received at|arrived at)\b/i.test(message)) return "in_transit";
}

export function latestSteadfastStage(events: SteadfastEvent[]) {
  const lastStatus = events.find((event) => event.provider_status);
  const statusStage = steadfastStage(lastStatus?.provider_status ?? "");
  if (statusStage && statusStage !== "in_transit" && statusStage !== "out_for_delivery") return statusStage;
  for (const event of events) {
    const stage = steadfastScanStage(event.message);
    if (stage) return stage;
  }
  return statusStage;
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
  const status = typeof event.status === "string" ? event.status.trim().toLowerCase().replace(/\s+/g, "_") : "";
  const kind = event.notification_type ?? (status && event.consignment_id ? "delivery_status" : null);
  if (kind !== "delivery_status" && kind !== "tracking_update") return "ignored";
  const consignment = steadfastConsignmentId(event.consignment_id);
  const invoice = typeof event.invoice === "string" ? event.invoice.trim() : "";
  const time = steadfastTimestamp(event.updated_at);
  const message = publicTrackingMessage(event.tracking_message);
  if (!consignment || !invoice || invoice.length > 100 || !time || (kind === "delivery_status" ? !status : !message)) return null;
  return { kind, consignment, invoice, time, status: kind === "delivery_status" ? status.slice(0, 64) : "", message };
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
    const message = publicTrackingMessage(row.text);
    if (message && time) events.push({ occurred_at: time, message, provider_status: "" });
  }
  return events;
}

export function mergeSteadfastEvents(webhooks: SteadfastEvent[], history: SteadfastEvent[]) {
  const unique = new Map<string, SteadfastEvent>();
  for (const event of [...history, ...webhooks]) {
    const key = JSON.stringify([event.occurred_at, event.message || event.provider_status]);
    if (event.provider_status || !unique.has(key)) unique.set(key, event);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
}
