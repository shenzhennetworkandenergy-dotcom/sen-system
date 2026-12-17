import { parseSteadfastTracking } from "./courier-tracking.ts";
import { steadfastConsignmentId } from "./steadfast-events.ts";

export type ParcelSnapshot = {
  orderId: string;
  invoice: string;
  pending: boolean;
  name: string | null;
  phone: string | null;
  address: string | null;
  items: string | null;
};

export function parseKilograms(value: string) {
  return /^\d{1,3}(?:\.\d{1,3})?$/.test(value) && Number(value) > 0 ? Number(value) : null;
}

export function parcelFields(parcel: ParcelSnapshot) {
  const phone = parcel.phone?.replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
    .replace(/[\s()-]/g, "").replace(/^(?:\+?88|0088)(?=01)/, "") ?? "";
  const name = parcel.name?.trim();
  const address = parcel.address?.trim();
  const items = parcel.items?.trim();
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(parcel.invoice) || !name || name === "Customer" || name.length > 100 ||
      !/^01[3-9]\d{8}$/.test(phone) || !address || address.length < 5 || address.length > 250 || !items) return null;
  return {
    invoice: parcel.invoice,
    recipient_name: name,
    recipient_phone: phone,
    recipient_address: address,
    cod_amount: 0,
    item_description: Array.from(items).length <= 250 ? items : Array.from(items).slice(0, 249).join("") + "…",
  };
}

type Result = { status: "booked"; id: string; code: string; path: string }
  | { status: "rejected" | "uncertain" };

export function readBooking(body: unknown, invoice: string): Result {
  if (!body || typeof body !== "object" || !("status" in body) || body.status !== 200 ||
      !("consignment" in body) || !body.consignment || typeof body.consignment !== "object") {
    return { status: "uncertain" };
  }
  const parcel = body.consignment as Record<string, unknown>;
  const id = steadfastConsignmentId(parcel.consignment_id);
  const code = typeof parcel.tracking_code === "string" ? parcel.tracking_code.trim() : "";
  const tracking = parseSteadfastTracking(code);
  if (!id || !tracking || tracking.code !== code || parcel.invoice !== invoice ||
      !/^0(?:\.0+)?$/.test(String(parcel.cod_amount))) return { status: "uncertain" };
  return { status: "booked", id, ...tracking };
}

// One network attempt. A lost response, duplicate invoice or uncertain outcome needs reconciliation.
export async function requestParcel(fields: NonNullable<ReturnType<typeof parcelFields>>, weight: number,
  keys: { apiKey: string; secret: string }, send: typeof fetch = fetch): Promise<Result> {
  try {
    const response = await send("https://portal.packzy.com/api/v1/create_order", {
      method: "POST",
      headers: { "Api-Key": keys.apiKey, "Secret-Key": keys.secret, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ...fields, note: "Packed weight: " + weight + " kg" }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 401 || response.status === 403) return { status: "rejected" };
    const body = await response.json();
    if (response.status === 422 && body?.errors && !body.consignment &&
        Object.keys(body.errors).length > 0 && Object.keys(body.errors).every(key =>
          ["recipient_name", "recipient_phone", "recipient_address", "item_description", "note"].includes(key))) {
      return { status: "rejected" };
    }
    if (response.ok) return readBooking(body, fields.invoice);
  } catch {
    // Never log credentials, addresses or the carrier's raw response.
  }
  return { status: "uncertain" };
}
