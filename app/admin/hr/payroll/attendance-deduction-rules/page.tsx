import Link from "next/link";
import { connection } from "next/server";
import { AttendanceDeductionRuleForm } from "@/components/hr/AttendanceDeductionRuleForm";
import { EmployeeCombobox } from "@/components/hr/EmployeeCombobox";
import { HrPage, hrCard, hrField, hrPrimary } from "@/components/hr/HrPage";
import { requireHrAdmin } from "@/lib/hr/admin";
import { resolveAttendanceWorkDate } from "@/lib/hr/attendance";
import { getHrEmployeeOptions } from "@/lib/hr/operational";
import type { AttendanceDeductionRule } from "@/lib/hr/payroll-autofill";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AttendanceDeductionRulesPage({ searchParams }: {
  searchParams: Promise<{ employee?: string; month?: string; success?: string; error?: string }>;
}) {
  await connection();
  await requireHrAdmin();
  const [params, employees] = await Promise.all([searchParams,getHrEmployeeOptions()]);
  const month = params.month && /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(params.month)
    ? params.month : resolveAttendanceWorkDate(new Date().toISOString(),"Asia/Dhaka").slice(0,7);
  const employee = employees.find(option => option.id === params.employee);
  let currency: string | null = null;
  let rule: AttendanceDeductionRule | null = null;
  if (employee) {
    const db = createSupabaseAdminClient();
    const [enrollment, setting] = await Promise.all([
      db.from("hr_employee_records").select("salary_currency").eq("id",employee.id).single(),
      db.from("hr_attendance_deduction_rules")
        .select("currency,effective_from,late_every,late_mode,late_amount,absence_mode,absence_amount")
        .eq("employee_record_id",employee.id).lte("effective_from",month + "-01")
        .order("effective_from",{ascending:false}).limit(1).maybeSingle(),
    ]);
    if (enrollment.error || setting.error) throw new Error("Unable to load attendance deduction rules.");
    currency = enrollment.data.salary_currency;
    rule = setting.data as AttendanceDeductionRule | null;
  }
  return <HrPage title="Attendance Deduction Rules" subtitle="Set employee-specific rules for payroll by salary month."
    success={params.success} error={params.error}>
    <Link href="/admin/hr/payroll" className="mb-4 inline-block text-sm font-semibold underline">Back to Payroll</Link>
    <form className={hrCard + " mb-4 flex flex-wrap items-end gap-3"} aria-label="Find employee deduction rules">
      <label className="min-w-56 flex-1 text-sm font-semibold">Employee
        <EmployeeCombobox employees={employees} name="employee" defaultValue={employee?.id} required className={hrField} />
      </label>
      <label className="text-sm font-semibold">Salary month
        <input type="month" name="month" defaultValue={month} required className={hrField} />
      </label>
      <button className={hrPrimary}>Load rules</button>
    </form>
    {employee && currency && <AttendanceDeductionRuleForm key={employee.id + month + JSON.stringify(rule)}
      employeeId={employee.id} employeeName={employee.label} month={month} currency={currency} rule={rule} />}
    {employee && !currency && <p className={hrCard}>Set the employee&apos;s salary currency in their enrollment to configure deductions.</p>}
  </HrPage>;
}
