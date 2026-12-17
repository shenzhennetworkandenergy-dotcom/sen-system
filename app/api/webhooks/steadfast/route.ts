import { timingSafeEqual } from "node:crypto";

import { parseSteadfastWebhook } from "@/lib/orders/steadfast-events";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.STEADFAST_WEBHOOK_TOKEN ?? "";
  const incoming = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (secret.length < 32 || incoming.length !== expected.length || !timingSafeEqual(incoming, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const event = parseSteadfastWebhook(body);
  if (!event) return Response.json({ error: "Invalid courier update" }, { status: 422 });
  if (event !== "ignored") {
    const { error } = await createSupabaseAdminClient().rpc("record_steadfast_delivery_event", {
      merchant_invoice: event.invoice,
      carrier_consignment: event.consignment,
      event_kind: event.kind,
      event_status: event.status,
      event_message: event.message,
      event_time: event.time,
    });
    if (error) {
      console.error("Unable to record Steadfast event", { code: error.code });
      return Response.json({ error: "Courier update unavailable" }, { status: 503 });
    }
  }
  return Response.json({ status: "success" });
}
