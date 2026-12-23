import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { markCourierPackedAction } from "@/app/admin/orders/courier-actions";
import { reportWorkAssignmentAction } from "@/app/employee/work/actions";
import { CourierHandoffForm } from "@/components/orders/CourierHandoffForm";
import { DeliveryHandoff } from "@/components/orders/DeliveryHandoff";
import { getEffectivePermissions } from "@/lib/auth/permissions";
import { requireProfile } from "@/lib/auth/session";
import { getOrderCourierDelivery } from "@/lib/orders/courier-tracking-data";
import { getAssignedDeliveryForEmployee } from "@/lib/orders/delivery-work";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function EmployeeWorkDetailPage({ params, searchParams }: { params: Promise<{ assignmentId: string }>; searchParams: Promise<{ courier_saved?: string; courier_error?: string; packing_error?: string }> }) {
  const { profile } = await requireProfile(["employee"]), { assignmentId } = await params;
  const db = createSupabaseAdminClient();
  const { data: assignment } = await db.from("work_scheduler_assignments").select("id,occurrence_date,scheduled_profile_id,effective_profile_id,status,report_note,reported_at,reassignment_note,work_item_id").eq("id", assignmentId).eq("effective_profile_id", profile.id).maybeSingle();
  if (!assignment) notFound();
  const { data: item } = await db.from("work_scheduler_items").select("title,description,work_type,customer_label,product_label,site_label,reference_label,delivery_for,customer_name_snapshot,customer_contact_snapshot,customer_phone_snapshot,customer_address_snapshot").eq("id", assignment.work_item_id).maybeSingle();
  if (!item) notFound();
  const [delivery, permissions] = await Promise.all([
    getAssignedDeliveryForEmployee(assignment.id, profile.id),
    getEffectivePermissions(profile.id),
  ]);
  const eligible = delivery && !delivery.cancelled && delivery.requestStatus === "fully_released"
    && (delivery.source === "eps" || delivery.invoiceNumber) ? delivery : null;
  const [courier, courierNotice] = await Promise.all([eligible ? getOrderCourierDelivery(eligible.orderId) : null, searchParams]);
  const canHandoff = eligible && (eligible.source === "eps" || courier ||
    (assignment.status === "PENDING" && !["partially_shipped", "shipped", "delivered"].includes(eligible.orderStatus)));
  const awaitingRelease = !!delivery && (!eligible || (!!courier && !courier.handed_off_at));
  return <DashboardShell title={item.title} employeePermissions={permissions} subtitle="Assignment details and completion report."><Link href="/employee/work" className="text-sm font-bold text-blue-700">← Back to My Work</Link><section className="mt-4 rounded-3xl border bg-white p-6 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.16em] text-blue-600">{item.work_type.replaceAll("_", " ")}</p><h1 className="mt-1 text-2xl font-black text-slate-950">{item.title}</h1></div><span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold">{assignment.status.replaceAll("_", " ")}</span></div><dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2"><div><dt className="font-bold text-slate-500">Scheduled date</dt><dd className="mt-1 font-semibold">{assignment.occurrence_date}</dd></div>{item.customer_name_snapshot ? <div className="sm:col-span-2 rounded-2xl border border-blue-100 bg-blue-50/50 p-4"><dt className="font-bold text-blue-900">Delivery customer</dt><dd className="mt-1 font-black text-slate-950">{item.customer_name_snapshot}</dd>{item.customer_contact_snapshot ? <p className="mt-1 text-sm text-slate-700">Contact: {item.customer_contact_snapshot}</p> : null}{item.customer_phone_snapshot ? <p className="text-sm text-slate-700">Phone: {delivery ? <a className="font-semibold text-blue-800 underline" href={`tel:${item.customer_phone_snapshot.replace(/[^+0-9]/g, "")}`}>{item.customer_phone_snapshot}</a> : item.customer_phone_snapshot}</p> : null}{item.customer_address_snapshot ? <p className="text-sm text-slate-700">Address: {item.customer_address_snapshot}</p> : null}</div> : null}<div><dt className="font-bold text-slate-500">Context</dt><dd className="mt-1 font-semibold">{delivery ? item.reference_label : item.customer_label ?? item.product_label ?? item.site_label ?? item.reference_label ?? "General work"}</dd></div></dl>{!eligible && <div className="mt-6 rounded-2xl bg-slate-50 p-4"><h2 className="font-bold text-slate-800">Instructions</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{item.description || "No additional instructions."}</p></div>}{delivery && <DeliveryHandoff delivery={delivery} />}{delivery && !delivery.cancelled && (
    <section id="delivery-packing" className="mt-4 rounded-2xl border border-blue-100 bg-blue-50 p-4">
      <h2 className="font-bold text-blue-950">Packing</h2>
      {courierNotice.packing_error ? <p role="alert" className="mt-2 text-sm text-red-800">Unable to record packing.</p> : null}
      {delivery.packedAt || delivery.requestStatus === "fully_released" ? (
        <p className="mt-2 text-sm text-emerald-900">{courier?.handed_off_at ? "Packed and handed to Steadfast." : eligible ? "Packed and ready for courier handoff." : "Packed. Complete Stock Out before handoff."}</p>
      ) : delivery.requestStatus === "revision_pending" || assignment.status !== "PENDING" ? (
        <p className="mt-2 text-sm text-slate-700">Packing is unavailable for this assignment.</p>
      ) : (
        <form action={markCourierPackedAction.bind(null, assignment.id)}>
          <p className="mt-2 text-sm text-slate-700">Pack the products, then mark them packed before completing Stock Out.</p>
          <button className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">Mark packed</button>
        </form>
      )}
    </section>
  )}{eligible && canHandoff ? <CourierHandoffForm salePayment={eligible.source === "sales" ? eligible.paymentStatus : undefined} actorId={profile.id} orderId={eligible.orderId} orderNumber={eligible.orderNumber} assignmentId={assignment.id} delivery={courier} notice={courierNotice} /> : null}{assignment.report_note ? <div className="mt-4 rounded-2xl bg-emerald-50 p-4"><h2 className="font-bold text-emerald-900">Report</h2><p className="mt-1 whitespace-pre-wrap text-sm text-emerald-800">{assignment.report_note}</p>{assignment.reported_at ? <p className="mt-2 text-xs text-emerald-700">Reported {new Date(assignment.reported_at).toLocaleString()}</p> : null}</div> : null}{assignment.status === "PENDING" ? <form action={reportWorkAssignmentAction} className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">{eligible && <p className="mb-3 text-sm font-semibold text-blue-900">Confirming the Steadfast handoff completes this task automatically. Use this report for a direct delivery or a problem.</p>}<input type="hidden" name="assignment_id" value={assignment.id}/><label className="block text-sm font-bold text-slate-700">Short report / remarks<textarea name="report_note" maxLength={2000} rows={4} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5" placeholder="What was completed or what blocked the work?"/></label><div className="mt-4 flex flex-wrap gap-2"><button name="status" value="COMPLETED" disabled={awaitingRelease} className="disabled:cursor-not-allowed disabled:opacity-50 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white">Mark completed</button><button name="status" value="UNABLE_TO_COMPLETE" className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-bold text-rose-700">Unable to complete</button></div></form> : null}</section></DashboardShell>;
}
