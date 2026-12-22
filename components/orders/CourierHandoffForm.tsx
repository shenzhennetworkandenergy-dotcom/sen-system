import { generateParcelAction, linkExistingParcelAction, recordCourierUpdateAction } from "@/app/admin/orders/courier-actions";
import { courierStages, courierTimelineComplete, staffCourierStages, steadfastTrackingUrl, type CourierDelivery } from "@/lib/orders/courier-tracking";
import { parcelFields } from "@/lib/orders/steadfast-booking";
import { assignedParcel, bookingMode, findBooking } from "@/lib/orders/steadfast-parcels";
import { CopyParcelCode, GenerateParcelButton } from "./ParcelControls";

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal text-slate-950";
const button = "self-end rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800";
const secondary = "rounded-lg border border-blue-200 bg-white px-4 py-2.5 text-sm font-bold text-blue-800 hover:bg-blue-50";

export async function CourierHandoffForm({ orderId, orderNumber, assignmentId = null, actorId, delivery, notice, salePayment }: {
  salePayment?: string;
  orderId: string;
  orderNumber: string;
  assignmentId?: string | null;
  actorId?: string;
  delivery: CourierDelivery | null;
  notice: { courier_saved?: string; courier_error?: string };
}) {
  const action = recordCourierUpdateAction.bind(null, orderId, assignmentId);
  const latest = delivery?.events[0]?.stage;
  const [booking, parcel] = await Promise.all([
    findBooking(orderId),
    actorId && assignmentId ? assignedParcel(actorId, assignmentId) : null,
  ]);
  const mode = bookingMode();
  const fields = parcel && parcelFields(parcel);
  const labelPath = `/employee/work/${assignmentId}/steadfast-label`;
  const waiting = booking && !booking.completed_at;
  const canReview = waiting && !assignmentId && booking.readyForReview;
  const canBook = assignmentId && parcel?.pending && !booking && !delivery;
  const demo = booking?.is_demo ?? (canBook && mode === "demo");

  return (
    <section id="courier-handoff" className="my-5 scroll-mt-6 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 text-slate-950 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Steadfast courier handoff</h2>
        {demo && <strong className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-950">LOCAL DEMO · No live booking</strong>}
      </div>
      <p className="mt-1 text-sm text-slate-700">Invoice · <strong className="select-all">{orderNumber}</strong></p>
      {salePayment && salePayment !== "paid" && !booking && !delivery && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        <strong>Payment: {salePayment.replaceAll("_", " ")}.</strong> Automatic booking is for prepaid sales only. Confirm collection terms with Sales before handing over a separately booked parcel.
      </p>}
      {notice.courier_saved && delivery ? <p role="status" className="mt-3 font-semibold text-emerald-800">Courier details saved.</p> : null}
      {notice.courier_error ? <p role="alert" className="mt-3 font-semibold text-red-800">{notice.courier_error}</p> : null}

      {canBook && parcel && assignmentId && (
        <div className="mt-4 rounded-xl border border-blue-100 bg-white p-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-600">Home delivery</dt><dd className="font-bold">{parcel.name} · {fields?.recipient_phone ?? parcel.phone}</dd>
              <dd className="break-words">{parcel.address}</dd></div>
            <div><dt className="text-slate-600">Parcel contents</dt><dd className="break-words font-semibold">{parcel.items}</dd>
              <dd className="mt-1 font-bold text-emerald-800">Prepaid · COD ৳0</dd></div>
          </dl>
          {!fields ? <p className="mt-3 text-sm text-red-800">Check the recipient, mobile number, address and product details before booking.</p>
            : mode === "off" ? <p className="mt-3 text-sm text-slate-700">Automatic booking is disabled. Use the manual handoff below.</p>
            : <form action={generateParcelAction.bind(null, orderId, assignmentId)} className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
              <label className="w-44 text-sm font-bold">Packed weight (kg)
                <input className={field} type="number" inputMode="decimal" min="0.001" max="999.999" step="0.001" name="weight_kg" required placeholder="e.g. 0.5" />
              </label>
              <GenerateParcelButton />
              <p className="w-full text-xs text-slate-600">Check the delivery details first. If already booked in Steadfast, use manual handoff instead.</p>
            </form>}
        </div>
      )}
      {waiting && !delivery && <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-bold">Booking pending · Do not book again</p>
        <p>Refresh to check the result. If still pending, ask an admin to verify this invoice in Steadfast and link the existing parcel.</p>
        {!assignmentId && !canReview && <p>Refresh two minutes after the request to link the parcel.</p>}
      </div>}

      {booking?.completed_at && delivery && (
        <div className="mt-4 rounded-xl border border-blue-100 bg-white p-4">
          <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
            <div><p className="text-slate-600">Tracking code</p><CopyParcelCode code={delivery.tracking_code} /></div>
            <div><p className="text-slate-600">Consignment ID</p><strong className="select-all text-base">{delivery.consignment_id}</strong></div>
            <div><p className="text-slate-600">Weight · COD</p><strong>{booking.weight_kg} kg · ৳0</strong></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {parcel && assignmentId && <>
              <a className={secondary} href={labelPath} target="_blank" rel="noreferrer">Print label ↗</a>
              <a className={secondary} href={labelPath + "/pdf"} download>Download PDF</a>
            </>}
            {!delivery.handed_off_at && (!assignmentId || parcel) && <form action={action}>
              <button className={button} name="stage" value="handed_off">Confirm handoff</button>
            </form>}
          </div>
          {!delivery.handed_off_at && <p className="mt-3 text-sm text-slate-600">Tracking is visible in My Orders. Confirm handoff only after Steadfast takes the parcel.</p>}
        </div>
      )}

      {(!booking || canReview) && <details open={!!delivery || !!canReview || !canBook || !fields || mode === "off"} className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-blue-800">{canReview ? "Link verified Steadfast parcel" : "Manual courier handoff"}</summary>
        <p className="mt-2">{canReview ? "Only enter the codes shown for this exact invoice in the merchant portal."
          : "For a parcel booked separately, enter the tracking details after handing it to Steadfast."}</p>
        <form action={canReview ? linkExistingParcelAction.bind(null, orderId) : action} className="mt-3 grid gap-3 lg:grid-cols-[1.2fr_1fr_auto]">
          <label className="font-semibold">
            Tracking code or link
            <input name="tracking" defaultValue={delivery ? steadfastTrackingUrl(delivery) : ""} required maxLength={200} autoComplete="off" className={field} />
          </label>
          <label className="font-semibold">
            Consignment ID{canReview ? "" : " (optional)"}
            <input name="consignment_id" required={!!canReview} defaultValue={delivery?.consignment_id ?? ""} inputMode="numeric" pattern="[0-9]{1,24}" maxLength={24} className={field} />
          </label>
          <button className={button}>{canReview ? "Link existing parcel" : delivery ? "Save tracking details" : "Publish courier handoff"}</button>
        </form>
      </details>}

      {delivery && latest ? (
        <div className="mt-4 border-t border-blue-200 pt-4">
          <p className="text-sm font-semibold">Latest SEN update · {courierStages[latest]}</p>
          {courierTimelineComplete(latest) || !delivery.handed_off_at || (booking && assignmentId && !parcel) ? null : (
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
