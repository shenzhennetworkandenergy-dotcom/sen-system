export const courierStages = {
  booked: "Booked · Awaiting handoff",
  handed_off: "Handed to Steadfast",
  in_transit: "In transit",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  on_hold: "On hold",
  returned: "Returned to SEN",
  partial_delivery: "Partially delivered",
  courier_cancelled: "Courier delivery cancelled",
  delivery_pending: "Delivery awaiting confirmation",
} as const;

export const staffCourierStages = ["in_transit", "out_for_delivery", "delivered", "on_hold", "returned"] as const;

export type CourierStage = keyof typeof courierStages;
export type CourierEvent = {
  id: number;
  stage: CourierStage;
  location: string | null;
  recorded_at: string;
};
export type CourierDelivery = {
  tracking_code: string;
  tracking_path: "t" | "tl";
  consignment_id: string | null;
  handed_off_at: string | null;
  is_demo: boolean;
  events: CourierEvent[];
};

const carrier = "https://steadfast.com.bd";
const codePattern = /^[A-Za-z0-9_-]{6,64}$/;

export function parseSteadfastTracking(input: string) {
  const value = input.trim();
  if (codePattern.test(value)) {
    return { code: value, path: value.length >= 20 ? "tl" : "t" };
  }
  try {
    const url = new URL(value);
    const match = /^\/(t|tl)\/([A-Za-z0-9_-]{6,64})\/?$/.exec(url.pathname);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        ["steadfast.com.bd", "www.steadfast.com.bd"].includes(url.hostname) && match) {
      return { code: match[2], path: match[1] };
    }
  } catch {
    return null;
  }
  return null;
}

export function steadfastTrackingUrl(delivery: Pick<CourierDelivery, "tracking_code" | "tracking_path">) {
  return new URL(`/${delivery.tracking_path}/${encodeURIComponent(delivery.tracking_code)}`, carrier).href;
}

export function courierTimelineComplete(stage: CourierStage | undefined) {
  return stage === "delivered" || stage === "returned";
}

export function courierOrderStatus<T extends string>(status: T, stage: CourierStage | undefined) {
  if (status === "received" || status === "cancelled") return status;
  if (stage === "booked") return status === "delivered" ? status : "preparing_delivery";
  if (stage === "delivered") return "delivered";
  if (stage === "returned") return "courier_returned";
  if (stage === "partial_delivery" || stage === "courier_cancelled" || stage === "delivery_pending") return stage;
  if (stage === "on_hold") return "courier_on_hold";
  return stage ? "on_the_way" : status;
}
