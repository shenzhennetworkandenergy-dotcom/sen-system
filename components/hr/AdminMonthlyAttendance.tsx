import { approveWeekendOvertimeAction } from "@/app/admin/hr/hr-actions";
import { AttendanceCalendarGrid, attendanceMonthFormat } from "@/components/hr/AttendanceCalendarGrid";
import { EmployeeCombobox } from "@/components/hr/EmployeeCombobox";
import { hrCard, hrField, hrPrimary } from "@/components/hr/HrPage";
import type { getAdminMonthlyAttendance } from "@/lib/hr/attendance-monthly.server";
import type { EmployeeOption } from "@/lib/hr/form-options";

export function AdminMonthlyAttendance({ employees, employeeId, month, monthly, grace }: {
  employees: EmployeeOption[];
  employeeId: string;
  month: string;
  monthly: Awaited<ReturnType<typeof getAdminMonthlyAttendance>> | null;
  grace: number;
}) {
  return <section id="monthly-attendance" className={hrCard + " relative z-20 mb-4 scroll-mt-24"}>
    <h2 className="text-lg font-bold">Attendance Calendar</h2>
    <form action="/admin/hr/attendance#monthly-attendance" className="mt-3 flex flex-wrap items-end gap-3">
      <label className="min-w-56 flex-1 text-sm font-semibold">Employee
        <EmployeeCombobox employees={employees} name="employee" defaultValue={employeeId} required className={hrField} />
      </label>
      <label className="text-sm font-semibold">Month<input type="month" name="month" defaultValue={month} required className={hrField} /></label>
      <button className={hrPrimary}>Show attendance</button>
    </form>
    {monthly && <div className="mt-6">
      <h3 className="mb-3 text-xl font-bold">{attendanceMonthFormat.format(new Date(monthly.month + "-01T00:00:00Z"))}</h3>
      <AttendanceCalendarGrid monthly={monthly} grace={grace} renderAction={day => day.canApprove &&
        <form action={approveWeekendOvertimeAction} className="mt-auto pt-2">
          <input type="hidden" name="employee_record_id" value={employeeId} />
          <input type="hidden" name="work_date" value={day.date} />
          <button className="w-full rounded-lg bg-white px-2 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
            aria-label={"Approve weekend duty for " + day.date}>Approve weekend duty</button>
        </form>} />
    </div>}
  </section>;
}
