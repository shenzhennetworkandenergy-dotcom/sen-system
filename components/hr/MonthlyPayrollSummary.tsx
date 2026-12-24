import { completePayrollException } from "@/app/admin/hr/payroll/payroll-actions";
import type { getPendingPayrollReviews } from "@/lib/hr/operational";
import type { MonthlyPayrollRun } from "@/lib/hr/payroll-autofill";
import { hrCard, hrField, hrSecondary } from "./HrPage";

export function MonthlyPayrollSummary({ run, reviews }: {
  run: MonthlyPayrollRun | null;
  reviews: Awaited<ReturnType<typeof getPendingPayrollReviews>>;
}) {
  return <section className={hrCard + " mb-5"} aria-label="Monthly draft payroll">
    <h2 className="font-bold">Monthly draft payroll</h2>
    <p className="mt-1 text-sm text-slate-600">On the 5th, the previous month’s payroll is prepared for admin approval. Payment is a separate step.</p>
    {run && <>
      <p className="mt-3 text-sm">Latest salary month <strong>{run.period_start.slice(0, 7)}</strong> · Proposed payment date <strong>{run.scheduled_for}</strong></p>
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt>Drafts created</dt><dd className="font-bold">{run.outcomes.filter(item => item.status === "generated").length}</dd></div>
        <div><dt>Existing payroll</dt><dd className="font-bold">{run.outcomes.filter(item => item.status === "existing").length}</dd></div>
        <div><dt>Open reviews across all months</dt><dd className="font-bold">{reviews.length}</dd></div>
      </dl>
    </>}
    {reviews.length > 0 && <details className="mt-4" open>
      <summary className="cursor-pointer font-semibold">Employees needing review</summary>
      <ul className="mt-2 divide-y text-sm">{reviews.map(item => <li key={item.period_start + item.employee_record_id} className="py-3">
        <strong>{item.full_name || item.employee_number} · {item.period_start.slice(0, 7)}</strong>
        <p className="mt-1">{item.reason}</p>
        <div className="mt-2 flex flex-wrap items-start gap-4">
          <a href="#create-payroll" className="font-semibold text-blue-800 underline">Prepare manually</a>
          <details>
            <summary className="cursor-pointer font-semibold">No further draft needed</summary>
            <form action={completePayrollException} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="employee_id" value={item.employee_record_id} />
              <input type="hidden" name="month" value={item.period_start} />
              <label>Reason for closing without a new draft<input name="review_note" required maxLength={500} className={hrField + " block w-full"} /></label>
              <button className={hrSecondary}>Complete review</button>
            </form>
          </details>
        </div>
      </li>)}</ul>
    </details>}
  </section>;
}
