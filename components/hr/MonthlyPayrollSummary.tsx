import type { EmployeeOption } from "@/lib/hr/form-options";
import type { MonthlyPayrollRun } from "@/lib/hr/payroll-autofill";
import { hrCard } from "./HrPage";

export function MonthlyPayrollSummary({ run, employees }: {
  run: MonthlyPayrollRun | null;
  employees: EmployeeOption[];
}) {
  const review = run?.outcomes.filter((item) => item.status === "needs_review") ?? [];
  const names = new Map(employees.map((employee) => [employee.id, employee.label]));

  return <section className={hrCard + " mb-5"} aria-label="Monthly draft payroll">
    <h2 className="font-bold">Monthly draft payroll</h2>
    {run ? <>
      <p className="mt-2 text-sm">Salary month <strong>{run.period_start.slice(0, 7)}</strong> · Proposed payment date <strong>{run.scheduled_for}</strong></p>
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt>Drafts created</dt><dd className="font-bold">{run.outcomes.filter((item) => item.status === "generated").length}</dd></div>
        <div><dt>Existing payroll</dt><dd className="font-bold">{run.outcomes.filter((item) => item.status === "existing").length}</dd></div>
        <div><dt>Needs review</dt><dd className="font-bold">{review.length}</dd></div>
      </dl>
      {!!review.length && <details className="mt-4" open>
        <summary className="cursor-pointer font-semibold">Employees needing review</summary>
        <ul className="mt-2 divide-y text-sm">{review.map((item) => <li key={item.employee_id} className="py-2">
          <strong>{names.get(item.employee_id) ?? "Archived employee"}</strong>
          <p>{item.reason}</p>
        </li>)}</ul>
      </details>}
    </> : <p className="mt-2 text-sm">No scheduled payroll runs yet. Active employees’ drafts are scheduled for the fifth of each month, Bangladesh time.</p>}
  </section>;
}
