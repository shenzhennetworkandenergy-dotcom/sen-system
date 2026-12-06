"use client";

import { useState } from "react";
import { saveAttendanceDeductionRuleAction } from "@/app/admin/hr/payroll/payroll-actions";
import type { AttendanceDeductionMode, AttendanceDeductionRule } from "@/lib/hr/payroll-autofill";

const hrCard = "rounded-2xl border bg-[var(--surface)] p-5 shadow-sm";
const hrField = "mt-1 w-full rounded-lg border bg-[var(--surface)] px-3 py-2.5 font-normal";
const hrPrimary = "rounded-lg bg-[var(--primary)] px-4 py-2.5 font-semibold text-[var(--primary-foreground)]";

export function AttendanceDeductionRuleForm({ employeeId, employeeName, month, currency, rule }: {
  employeeId: string;
  employeeName: string;
  month: string;
  currency: string;
  rule: AttendanceDeductionRule | null;
}) {
  const [lateMode,setLateMode] = useState<AttendanceDeductionMode>(rule?.late_mode ?? "none");
  const [absenceMode,setAbsenceMode] = useState<AttendanceDeductionMode>(rule?.absence_mode ?? "none");
  const labels = [
    { value:"none", text:"No automatic deduction" },
    { value:"fixed", text:"Fixed amount" },
    { value:"daily_rate", text:"One day of base salary" },
  ];
  const options = labels.map(option => <option key={option.value} value={option.value}>{option.text}</option>);
  return <form action={saveAttendanceDeductionRuleAction} className={hrCard}>
    <input type="hidden" name="employee_record_id" value={employeeId} />
    <input type="hidden" name="effective_month" value={month} />
    <h2 className="font-bold">{employeeName}</h2>
    <p className="mt-1 text-sm text-[var(--muted-text)]">
      Save for {month}. The rule applies from this salary month until a newer rule takes effect.
      {rule ? " Current rule starts " + rule.effective_from.slice(0,7) + "." : " This employee has no earlier rule."}
    </p>
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <fieldset className="rounded-xl border p-4">
        <legend className="px-2 font-semibold">Late arrivals</legend>
        <label className="block text-sm font-semibold">Late deduction method
          <select name="late_mode" value={lateMode} onChange={event=>setLateMode(event.target.value as AttendanceDeductionMode)} className={hrField}>{options}</select>
        </label>
        {lateMode !== "none" && <label className="mt-3 block text-sm font-semibold">Late days per deduction
          <input type="number" name="late_every" min="1" step="1" defaultValue={rule?.late_every ?? ""} required className={hrField} />
        </label>}
        {lateMode === "fixed" && <label className="mt-3 block text-sm font-semibold">Amount per group ({currency})
          <input type="number" name="late_amount" min="0.01" step="0.01" defaultValue={rule?.currency === currency ? rule.late_amount ?? "" : ""} required className={hrField} />
        </label>}
        <p className="mt-2 text-sm text-[var(--muted-text)]">Only complete groups count. Pending and approved late reviews are excluded from the charge.</p>
      </fieldset>
      <fieldset className="rounded-xl border p-4">
        <legend className="px-2 font-semibold">Absences</legend>
        <label className="block text-sm font-semibold">Absence deduction method
          <select name="absence_mode" value={absenceMode} onChange={event=>setAbsenceMode(event.target.value as AttendanceDeductionMode)} className={hrField}>{options}</select>
        </label>
        {absenceMode === "fixed" && <label className="mt-3 block text-sm font-semibold">Amount per absent day ({currency})
          <input type="number" name="absence_amount" min="0.01" step="0.01" defaultValue={rule?.currency === currency ? rule.absence_amount ?? "" : ""} required className={hrField} />
        </label>}
        <p className="mt-2 text-sm text-[var(--muted-text)]">Only recorded absences on scheduled workdays count. The daily rate is base salary divided by scheduled workdays in the salary period.</p>
      </fieldset>
    </div>
    <button className={hrPrimary + " mt-4"}>Save deduction rules</button>
  </form>;
}
