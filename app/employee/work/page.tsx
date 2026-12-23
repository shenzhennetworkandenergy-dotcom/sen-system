import { DashboardShell } from "@/components/dashboard/Shell";
import { getEffectivePermissions } from "@/lib/auth/permissions";
import { requireProfile } from "@/lib/auth/session";
import type { DeliverySummary } from "@/lib/orders/delivery-schedule";
import { getEmployeeWorkDashboard, type WorkSchedulerAssignment } from "@/lib/work-scheduler/data";

export const dynamic = "force-dynamic";

const typeLabel: Record<string, string> = { GENERAL: "General", CUSTOMER_FOLLOW_UP: "Customer follow-up", PRODUCT_DELIVERY: "Product delivery", PROJECT_SITE_VISIT: "Site visit", OTHER: "Other" };
const statusClass: Record<string, string> = { PENDING: "border-red-200 bg-red-50 text-red-800", COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-800", UNABLE_TO_COMPLETE: "border-rose-200 bg-rose-50 text-rose-800" };

function AssignmentCard({ assignment }: { assignment: WorkSchedulerAssignment }) {
  return <article className={`rounded-2xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${assignment.status === "PENDING" ? "border-amber-200" : "border-slate-200 opacity-90"}`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><span className="text-xs font-bold uppercase tracking-[.14em] text-blue-600">{typeLabel[assignment.work_type] ?? "Work"}</span><h3 className="mt-1 text-lg font-black text-slate-950">{assignment.title}</h3></div><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${statusClass[assignment.status]}`}>{assignment.status.replaceAll("_", " ")}</span></div>
    <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{assignment.description || "No additional instructions."}</p>
    <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">{assignment.customer_label ? <span className="rounded-full bg-slate-100 px-2 py-1">Customer: {assignment.customer_label}</span> : null}{assignment.product_label ? <span className="rounded-full bg-slate-100 px-2 py-1">Product: {assignment.product_label}</span> : null}{assignment.site_label ? <span className="rounded-full bg-slate-100 px-2 py-1">Site: {assignment.site_label}</span> : null}</div>
    <div className="mt-4 flex items-end justify-between gap-3"><time className="text-xs font-semibold text-slate-500">{assignment.occurrence_date}</time><a href={`/employee/work/${assignment.id}`} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-700">Open work →</a></div>
  </article>;
}

function DeliveryCard({ assignment, delivery }: { assignment: WorkSchedulerAssignment; delivery: DeliverySummary }) {
  const path = `/employee/work/${assignment.id}`;
  const customer = assignment.customer_name_snapshot || assignment.customer_label || "Customer not specified";
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-[.14em] text-blue-700">Product delivery</span>
        <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${statusClass[assignment.status]}`}>{assignment.status.replaceAll("_", " ")}</span>
      </div>
      <h3 className="mt-2 break-words text-lg font-black leading-snug text-slate-950">{customer}</h3>
      <p className="mt-1 text-sm font-medium text-slate-600 [overflow-wrap:anywhere]">Order {delivery.orderNumber}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-4 text-blue-700">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="3" />
        </svg>
        Destination <strong className="text-slate-900">{delivery.district ?? "District not specified"}</strong>
      </div>
      <ul aria-label="Products to deliver" className="my-4 divide-y divide-slate-200 rounded-xl bg-slate-50 px-3">
        {delivery.items.map(line => (
          <li key={line.id} className="flex items-start justify-between gap-3 py-3 text-sm font-semibold text-slate-900">
            <span className="min-w-0 [overflow-wrap:anywhere]">{line.name}</span>
            <span className="shrink-0 rounded-md bg-blue-100 px-2 py-0.5 font-bold tabular-nums text-blue-900">{line.quantity} {line.quantity === 1 ? "pc" : "pcs"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="space-y-1 font-medium text-slate-600">
          <time dateTime={assignment.occurrence_date}>{assignment.occurrence_date}</time>
          {delivery.stockReleased && <p className="font-semibold text-emerald-800">Stock released</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 font-bold">
          {delivery.hasChallan && <a className="py-2 text-blue-700 hover:underline" href={`${path}/delivery-challan`}>View challan</a>}
          <a className="rounded-lg bg-slate-950 px-3 py-2 text-white hover:bg-blue-700" href={path}>Open work →</a>
        </div>
      </div>
    </article>
  );
}

export default async function EmployeeWorkPage({ searchParams }: { searchParams: Promise<{ success?: string; error?: string }> }) {
  const { profile } = await requireProfile(["employee"]);
  const [data, params, permissions] = await Promise.all([getEmployeeWorkDashboard(profile.id), searchParams, getEffectivePermissions(profile.id)]);
  const { pending, due, tomorrow, upcoming, completed, overdue, totalPending, deliveries } = data;
  const section = (title: string, items: WorkSchedulerAssignment[], tone: string) => (
    <section className="mt-6" aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className={`text-lg font-black ${tone}`}>{title} <span className="ml-1 text-sm font-semibold text-slate-600">({items.length})</span></h2>
        {title === "Today" && pending > 0 && <span className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-sm font-black text-red-800">{pending} pending</span>}
      </div>
      {items.length ? <div className="grid gap-4 lg:grid-cols-2">{items.map(assignment => {
        const delivery = deliveries.get(assignment.id);
        return delivery
          ? <DeliveryCard key={assignment.id} assignment={assignment} delivery={delivery} />
          : <AssignmentCard key={assignment.id} assignment={assignment} />;
      })}</div> : <p className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-4 text-sm text-slate-600">
        {title === "Today" ? "No open assignments today." : title === "Tomorrow" ? "No work scheduled for tomorrow." : "No upcoming assignments yet."}
      </p>}
    </section>
  );
  return (
    <DashboardShell title="My Work" employeePermissions={permissions} subtitle="Your assignments and delivery schedule.">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#102a72] via-blue-700 to-indigo-700 p-5 text-white shadow-lg shadow-blue-100 sm:p-6">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Your work schedule</h1>
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-blue-100">
            {[
              ["Pending now", totalPending],
              ["Overdue deliveries", overdue.length],
              ["Completed today", completed.length + due.filter(row => row.status === "COMPLETED").length],
            ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd className="text-xl font-bold text-white">{count}</dd></div>)}
          </dl>
        </div>
        <div className="rounded-2xl border border-white/80 bg-white p-5 text-center shadow-lg">
          <p className="text-xs font-bold uppercase tracking-[.16em] text-slate-700">Today</p>
          <p className="mt-1 text-4xl font-black text-red-700">{pending}</p>
          <p className="text-sm font-semibold text-red-700">pending</p>
        </div>
      </section>
      {params.success || params.error ? <p className={`mt-4 rounded-xl border p-3 text-sm font-semibold ${params.error ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{params.error ?? params.success}</p> : null}
      {section("Today", due, "text-blue-800")}
      {overdue.length > 0 && section("Overdue deliveries", overdue, "text-red-700")}
      {section("Tomorrow", tomorrow, "text-violet-800")}
      {section("Upcoming", upcoming, "text-cyan-800")}
      {completed.length > 0 && <details className="mt-6 rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-bold text-emerald-800">Completed deliveries ({completed.length})</summary>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">{completed.map(row => (
          <li key={row.id} className="py-2"><a className="text-blue-800 hover:underline" href={`/employee/work/${row.id}`}>{row.title} · {row.customer_name_snapshot || row.customer_label}</a></li>
        ))}</ul>
      </details>}
    </DashboardShell>
  );
}
