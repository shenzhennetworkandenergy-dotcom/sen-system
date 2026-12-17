import { recordCourierUpdateAction } from "@/app/admin/orders/courier-actions";
import { courierStages, courierTimelineComplete, staffCourierStages, steadfastTrackingUrl, type CourierDelivery } from "@/lib/orders/courier-tracking";

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal text-slate-950";
const button = "self-end rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800";

export function CourierHandoffForm({ orderId, orderNumber, assignmentId = null, delivery, notice }: {
  orderId: string;
  orderNumber: string;
  assignmentId?: string | null;
  delivery: CourierDelivery | null;
  notice: { courier_saved?: string; courier_error?: string };
}) {
  const action = recordCourierUpdateAction.bind(null, orderId, assignmentId);
  const latest = delivery?.events[0]?.stage;

  return (
    <section id="courier-handoff" className="my-5 scroll-mt-6 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 text-slate-950 sm:p-5">
      <h2 className="text-lg font-bold">Steadfast courier handoff</h2>
      <p className="mt-1 text-sm text-slate-600">After handing the parcel to Steadfast, paste the tracking code or link. The customer will see it under My Orders.</p>
      <p className="mt-2 text-sm text-slate-700">Use <strong className="select-all">{orderNumber}</strong> as the Invoice / Reference when booking in Steadfast.</p>
      {notice.courier_saved ? <p role="status" className="mt-3 font-semibold text-emerald-800">Courier details saved.</p> : null}
      {notice.courier_error ? <p role="alert" className="mt-3 font-semibold text-red-800">{notice.courier_error}</p> : null}
      <form action={action} className="mt-4 grid gap-3 lg:grid-cols-[1.2fr_1fr_auto]">
        <label className="text-sm font-semibold">
          Tracking code or link
          <input name="tracking" defaultValue={delivery ? steadfastTrackingUrl(delivery) : ""} required maxLength={200} autoComplete="off" className={field} />
        </label>
        <label className="text-sm font-semibold">
          Consignment ID (optional)
          <input name="consignment_id" defaultValue={delivery?.consignment_id ?? ""} inputMode="numeric" pattern="[0-9]{1,24}" maxLength={24} className={field} />
        </label>
        <button className={button}>{delivery ? "Save tracking details" : "Publish courier handoff"}</button>
      </form>
      {delivery && latest ? (
        <div className="mt-4 border-t border-blue-200 pt-4">
          <p className="text-sm font-semibold">Latest SEN update · {courierStages[latest]}</p>
          {courierTimelineComplete(latest) ? null : (
            <form action={action} className="mt-3 grid gap-3 lg:grid-cols-[1fr_1.2fr_auto]">
              <label className="text-sm font-semibold">
                New delivery status
                <select name="stage" defaultValue="" required className={field}>
                  <option value="" disabled>Select update</option>
                  {staffCourierStages.map((stage) => <option key={stage} value={stage}>{courierStages[stage]}</option>)}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Hub or area (optional, visible to customer)
                <input name="location" maxLength={120} autoComplete="off" className={field} />
              </label>
              <button className={button}>Publish update</button>
            </form>
          )}
        </div>
      ) : null}
    </section>
  );
}
