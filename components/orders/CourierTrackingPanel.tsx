import { courierStages, steadfastTrackingUrl, type CourierDelivery, type CourierStage } from "@/lib/orders/courier-tracking";
import { checkpointTitle, eventStage, steadfastStatusLabel, type SteadfastEvent } from "@/lib/orders/steadfast-events";

const formatTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Dhaka",
});
function Time({ at }: { at: string }) {
  return <time dateTime={at}>{formatTime.format(new Date(at))}</time>;
}

export function CourierTrackingPanel({ delivery, events, stage, status, latestAt, checkedAt, delayed }: {
  delivery: CourierDelivery;
  events: SteadfastEvent[];
  stage?: CourierStage;
  status: string;
  latestAt?: string;
  checkedAt?: string;
  delayed: boolean;
}) {
  const current = stage && stage !== "handed_off" ? courierStages[stage]
    : steadfastStatusLabel(status) || (stage ? courierStages[stage] : "Awaiting updates");
  const timeline = [
    ...delivery.events.map(event => ({
      id: "sen-" + event.id, title: courierStages[event.stage], detail: event.location,
      at: event.recorded_at, source: "SEN", stage: event.stage,
    })),
    ...events.map((event, index) => {
      const eventStatus = eventStage(event);
      const title = checkpointTitle(event) || (eventStatus && courierStages[eventStatus]) ||
        steadfastStatusLabel(event.provider_status) || "Tracking update";
      return {
        id: "steadfast-" + index, title, detail: event.message === title ? "" : event.message,
        at: event.occurred_at, source: "Steadfast", stage: eventStatus,
      };
    }),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const oldest = [...events].reverse();
  const entered = oldest.find(e => /(?:consignment|parcel) (?:has been )?created/i.test(e.message));
  const hubs = oldest.flatMap(event => {
    const name = event.message.match(/^(?:consignment|parcel) (?:has been )?(?:received|arrived) at ([^.!]+)[.!]?$/i)?.[1];
    return name ? [{ name: name.trim().toLowerCase(), time: event.occurred_at }] : [];
  });
  const approved = oldest.find(e => e.provider_status === "pending" || /approved|updated as pending/i.test(e.message));
  const rider = oldest.find(e => eventStage(e) === "out_for_delivery");
  const delivered = stage === "delivered";
  const steps = [
    { label: "Entered", time: entered?.occurred_at, done: Boolean(entered || events.length || delivery.tracking_code) },
    { label: "Approved", time: approved?.occurred_at, done: Boolean(approved || rider || delivered || stage === "in_transit" || stage === "out_for_delivery") },
    { label: "With a rider", time: rider?.occurred_at, done: Boolean(rider || delivered || stage === "out_for_delivery") },
    { label: "Delivered", time: delivered ? latestAt : undefined, done: delivered },
  ];
  const issue = stage && ["on_hold", "returned", "partial_delivery", "courier_cancelled", "delivery_pending"].includes(stage);
  const tone = delivered ? "bg-emerald-100 text-emerald-900"
    : issue ? "bg-amber-100 text-amber-900" : "bg-sky-100 text-sky-900";

  return (
    <article aria-label="Steadfast Courier" className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-lg font-bold !text-slate-950">Steadfast Courier</h3>
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${tone}`} role="status">
            <span aria-hidden className="size-2 rounded-full bg-current" />{current}
          </span>
        </div>
        {delivery.is_demo ? <p className="text-xs font-medium text-slate-600">Local demo · No parcel was sent</p> :
          <a href={steadfastTrackingUrl(delivery)} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50">Track on Steadfast ↗</a>}
      </header>
      <div className="grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 bg-slate-50/80 p-4 sm:p-6">
          <div className="lg:sticky lg:top-24">
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              <div className="min-w-0"><dt className="text-xs font-medium text-slate-600">Tracking code</dt>
                <dd className="mt-1 break-all font-mono text-sm font-semibold">{delivery.tracking_code}</dd></div>
              {delivery.consignment_id && <div><dt className="text-xs font-medium text-slate-600">Consignment ID</dt>
                <dd className="mt-1 font-mono text-sm font-semibold">#{delivery.consignment_id}</dd></div>}
            </dl>
            <ol aria-label="Courier progress" className="mt-6 grid grid-cols-4">
              {steps.map((step, i) => (
                <li key={step.label} className="relative min-w-0 text-center">
                  {i > 0 && <span aria-hidden className={`absolute top-3 right-1/2 h-0.5 w-full ${step.done ? "bg-emerald-500" : "bg-slate-200"}`} />}
                  <span aria-hidden className={`relative z-10 mx-auto grid size-6 place-items-center rounded-full text-xs font-bold ring-4 ring-slate-50 ${step.done ? "bg-emerald-600 text-white" : "border border-slate-300 bg-white text-slate-500"}`}>
                    {step.done ? "✓" : i + 1}
                  </span>
                  <p className="mt-2 text-xs font-semibold"><span className="sr-only">{step.done ? "Completed " : "Pending "}</span>{step.label}</p>
                  {step.time && <p className="mt-1 hidden text-[11px] leading-4 text-slate-500 sm:block"><Time at={step.time} /></p>}
                </li>
              ))}
            </ol>
            <div className={`mt-6 rounded-xl p-3 text-sm ${tone}`}>
              <strong>{current}</strong>
              {latestAt && <p className="mt-0.5"><Time at={latestAt} /> · Bangladesh time</p>}
            </div>
            {hubs.length > 0 && (
              <section aria-label="Scanned locations" className="mt-5 hidden rounded-xl border border-slate-200 bg-white px-4 pt-4 pb-1 lg:block">
                <h4 className="mb-4 text-sm font-semibold !text-slate-900">Scanned locations</h4>
                <ol>
                  {hubs.map((hub, i) => (
                    <li key={i} className="relative ms-2 border-s border-dashed border-blue-300 pb-5 ps-5 last:border-transparent">
                      <span aria-hidden className="absolute top-1.5 -start-[5px] size-2.5 rounded-full border-2 border-blue-700 bg-white ring-4 ring-blue-50" />
                      <div className="flex flex-wrap items-center justify-between gap-x-2">
                        <p className="text-sm font-semibold text-slate-800 capitalize">{hub.name}</p>
                        <p className="text-xs text-slate-500"><Time at={hub.time} /></p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {checkedAt && <p className="mt-3 text-xs text-slate-600">Status last checked <Time at={checkedAt} /></p>}
            {delayed && <p className="mt-2 text-xs text-amber-800">Steadfast is unavailable. Showing saved updates.</p>}
          </div>
        </div>
        <section className="min-w-0 border-t border-slate-200 px-4 py-5 sm:px-6 lg:border-t-0 lg:border-l">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h4 className="font-bold !text-slate-950">Tracking updates</h4>
            <span className="text-xs text-slate-600">Newest first · Bangladesh time</span>
          </div>
          <ol className="mt-5" aria-label="Tracking updates">
            {timeline.map((event, index) => (
              <li key={event.id} className="relative ms-2 border-s-2 border-slate-200 pb-5 ps-5 last:border-transparent last:pb-0">
                <span aria-hidden className={`absolute top-1.5 -start-[7px] size-3 rounded-full ring-4 ${event.stage === "on_hold" ? "bg-amber-500 ring-amber-50" : !index && event.stage === "delivered" ? "bg-emerald-500 ring-emerald-100" : !index ? "bg-blue-600 ring-blue-100" : "border-2 border-slate-300 bg-white ring-white"}`} />
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <p className={`text-sm font-bold ${event.stage === "delivered" ? "text-emerald-800" : "text-slate-900"}`}>{event.title}</p>
                  <p className="text-xs text-slate-500"><Time at={event.at} /></p>
                </div>
                {event.detail && event.detail.toLowerCase().replace(/[.!]$/, "") !== event.title.toLowerCase() && <p className="mt-1 text-sm leading-5 wrap-anywhere text-slate-600">{event.detail}</p>}
                {event.source === "SEN" && <p className="mt-1 text-xs font-medium text-blue-800">SEN</p>}
              </li>
            ))}
          </ol>
          {!timeline.length && <p className="text-sm text-slate-600">Waiting for the first courier scan.</p>}
        </section>
      </div>
    </article>
  );
}
