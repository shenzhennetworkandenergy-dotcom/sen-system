import { steadfastStage, mergeSteadfastEvents, parseSteadfastHistory, parseSteadfastStatus, type SteadfastEvent } from "./steadfast-events.ts";

export type TrackingCache = {
  order_id: string;
  tracking_code: string;
  consignment_id: string | null;
  checked_at: string;
  status_checked_at: string | null;
  delivery_status: string;
  history: SteadfastEvent[];
};

export type ParcelRef = Pick<TrackingCache, "order_id" | "tracking_code" | "consignment_id"> & { invoice: string };

export function matchingCache(parcel: ParcelRef, cache?: TrackingCache | null) {
  return cache && cache.order_id === parcel.order_id && cache.consignment_id === parcel.consignment_id &&
    cache.tracking_code === parcel.tracking_code ? cache : undefined;
}

// Carrier status responses may be cached for a minute. A failed lookup must
// neither erase previous checkpoints nor manufacture a new delivery timestamp.
export async function readSteadfast(parcel: ParcelRef, previous: TrackingCache | undefined,
  keys: { apiKey: string; secret: string }, send: typeof fetch = fetch): Promise<TrackingCache> {
  const { order_id, tracking_code, consignment_id, invoice } = parcel;
  const prior = matchingCache(parcel, previous);
  async function lookup(path: string, value: string) {
    try {
      const res = await send("https://portal.packzy.com/api/v1/" + path + "/" + encodeURIComponent(value), {
        method: "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3200),
        headers: { "Api-Key": keys.apiKey, "Secret-Key": keys.secret, Accept: "application/json" },
      });
      if (res.ok) return await res.json();
    } catch {
      // The stored webhook log and last verified carrier response remain visible.
    }
  }
  const checked_at = new Date().toISOString();
  const [status, scans] = await Promise.all([
    consignment_id ? lookup("status_by_cid", consignment_id) : lookup("status_by_trackingcode", tracking_code),
    consignment_id ? lookup("trackings_by_invoice", invoice) : null,
  ]);
  const current = parseSteadfastStatus(status, consignment_id, tracking_code);
  const lastStage = steadfastStage(prior?.delivery_status ?? "");
  const newStage = steadfastStage(current);
  // A delayed pending response should not reopen a completed sale.
  const regressed = (lastStage === "delivered" || lastStage === "returned")
    && (!newStage || ["in_transit", "out_for_delivery", "on_hold"].includes(newStage));
  const history = mergeSteadfastEvents(parseSteadfastHistory(scans, consignment_id), prior?.history ?? []);
  return {
    order_id, tracking_code, consignment_id, checked_at,
    status_checked_at: current && !regressed ? checked_at : prior?.status_checked_at ?? null,
    delivery_status: current && !regressed ? current : prior?.delivery_status ?? "", history,
  };
}
