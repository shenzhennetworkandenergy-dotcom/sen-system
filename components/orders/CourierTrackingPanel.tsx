import { courierStages, steadfastTrackingUrl, type CourierDelivery } from "@/lib/orders/courier-tracking";

import { steadfastScanStage, steadfastStage, steadfastStatusLabel, type SteadfastEvent } from "@/lib/orders/steadfast-events";
import type { CourierStage } from "@/lib/orders/courier-tracking";

const formatTime = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

export function CourierTrackingPanel({ delivery, carrierEvents, carrierStage, carrierStatus }: {
  delivery: CourierDelivery;
  carrierEvents: SteadfastEvent[];
  carrierStage?: CourierStage;
  carrierStatus: string;
}) {
  const latest = carrierStage ?? delivery.events[0]?.stage;
  const current = carrierStage ? courierStages[carrierStage]
    : latest && latest !== "handed_off" ? courierStages[latest]
    : steadfastStatusLabel(carrierStatus) || (latest ? courierStages[latest] : "");
  const timeline = [
    ...delivery.events.map((event) => ({
      id: `sen-${event.id}`, title: courierStages[event.stage], detail: event.location,
      at: event.recorded_at, source: "SEN",
    })),
    ...carrierEvents.map((event, index) => {
      const stage = steadfastStage(event.provider_status) ?? (event.provider_status ? undefined : steadfastScanStage(event.message));
      return {
        id: `steadfast-${index}`, title: stage ? courierStages[stage] : steadfastStatusLabel(event.provider_status) || "Tracking update",
        detail: event.message, at: event.occurred_at, source: "Steadfast",
      };
    }),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const tone = latest === "delivered" ? "bg-emerald-100 text-emerald-900"
    : latest && ["on_hold", "returned", "partial_delivery", "courier_cancelled", "delivery_pending"].includes(latest) ? "bg-amber-100 text-amber-900"
    : "bg-sky-100 text-sky-950";

  return (
    <article className="overflow-hidden rounded-2xl border border-sky-200 bg-white text-slate-950 shadow-sm">
      <header className="bg-linear-to-br from-slate-950 via-blue-950 to-sky-800 p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="text-xl font-bold !text-white">Steadfast Courier</h3>
          {current ? <span className={`rounded-full px-3 py-1 text-sm font-semibold ${tone}`}>{current}</span> : null}
        </div>
        <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-4">
          <div className="min-w-0"><dt className="text-sm text-sky-100">Tracking code</dt><dd className="break-all font-mono font-semibold">{delivery.tracking_code}</dd></div>
          {delivery.consignment_id ? <div><dt className="text-sm text-sky-100">Consignment ID</dt><dd className="font-semibold">{delivery.consignment_id}</dd></div> : null}
        </dl>
        {delivery.is_demo ? <p className="mt-4 text-sm text-amber-100">Local demo · No parcel was sent</p> : <a href={steadfastTrackingUrl(delivery)} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-blue-950 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          Track on Steadfast <span aria-hidden="true">↗</span>
        </a>}
      </header>
      <section className="p-5 sm:p-6">
        <h4 className="font-bold">Delivery timeline</h4>
        <p className="mt-1 text-sm text-slate-600">SEN handoff and courier updates · Bangladesh time</p>
        <ol className="mt-4">
          {timeline.map((event, index) => (
            <li key={event.id} className="relative ms-2 border-s-2 border-sky-100 pb-5 ps-5 last:border-transparent last:pb-0">
              <span aria-hidden="true" className={`absolute -start-[7px] top-1.5 size-3 rounded-full ring-4 ring-white ${index ? "bg-sky-300" : "bg-blue-700"}`} />
              <p className="font-semibold">{event.title}</p>
              {event.detail ? <p className="break-words text-sm text-slate-600">{event.detail}</p> : null}
              <p className="text-sm text-slate-600">{event.source} · <time dateTime={event.at}>{formatTime.format(new Date(event.at))}</time></p>
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
