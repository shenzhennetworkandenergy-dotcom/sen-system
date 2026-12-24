import { connection } from "next/server";
import { AdminMonthlyAttendance } from "@/components/hr/AdminMonthlyAttendance";
import { AttendanceTimeFields } from "@/components/hr/AttendanceTimeFields";
import { EmployeeCombobox } from "@/components/hr/EmployeeCombobox";
import { HrPage, hrCard, hrField, hrPrimary, relation } from "@/components/hr/HrPage";
import { ConfirmSubmitButton } from "@/components/ui/ConfirmSubmitButton";
import { getDeletionMode } from "@/lib/deletion/settings";
import { formatAttendanceVariance } from "@/lib/hr/attendance";
import { resolveAttendanceMonth } from "@/lib/hr/attendance-monthly";
import { getAdminMonthlyAttendance } from "@/lib/hr/attendance-monthly.server";
import { attendanceStatuses } from "@/lib/hr/types";
import { requireHrAdmin } from "@/lib/hr/admin";
import { getPendingLateReviews, getHrAttendance, getHrEmployeeOptions, getPendingWeekendDuty } from "@/lib/hr/operational";
import { reviewCorrectionAction, approveWeekendOvertimeAction, deleteAttendanceAction, importAttendanceCsvAction, recordAttendanceAction, recordManualDutyAction } from "../hr-actions";

export const dynamic = "force-dynamic";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string; employee?: string; month?: string; success?: string; error?: string; duty_review?: string; duty_date?: string; duty_type?: string }> }) {
  await connection();
  await requireHrAdmin();
  const params = await searchParams;
  const date = params.date || new Date().toISOString().slice(0, 10);
  const [data, employees, deletionMode, weekendDuty, lateReviews] = await Promise.all([
    getHrAttendance(date), getHrEmployeeOptions(), getDeletionMode(), getPendingWeekendDuty(), getPendingLateReviews(),
  ]);
  const employeeId = employees.find((employee) => employee.id === params.employee)?.id ?? "";
  const month = resolveAttendanceMonth(params.month, date);
  const monthly = employeeId ? await getAdminMonthlyAttendance(employeeId, month) : null;
  return <HrPage title="Attendance" subtitle="Record and review timezone-aware attendance from manual, CSV and device sources." success={params.success} error={params.error}>
    <div id="pending-attendance" className="scroll-mt-24">
      {lateReviews.length > 0 && <section className={hrCard + " mb-4"} aria-label="Late reviews awaiting approval">
        <h2 className="font-bold">Late reviews awaiting approval <span className="ml-1 rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">{lateReviews.length}</span></h2>
        <ul className="mt-2 divide-y">{lateReviews.map(item => {
          const employee = relation(item.hr_employee_records);
          return <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <strong>{relation(employee?.profiles)?.full_name || employee?.employee_number}</strong> · {item.work_date}
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 [overflow-wrap:anywhere]">{item.reason}</p>
            </div>
            <form action={reviewCorrectionAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="correction_id" value={item.id} />
              <input type="hidden" name="return_to" value="/admin/hr/attendance" />
              <input name="review_note" className={hrField + " mt-0"} placeholder="Review note" aria-label="Late review note" />
              <button name="decision" value="approved" className={hrPrimary}>Approve</button>
              <button name="decision" value="rejected" className="rounded-lg border border-red-200 px-4 py-2 font-semibold text-red-800">Reject</button>
            </form>
          </li>;
        })}</ul>
      </section>}
    {weekendDuty.length>0 && <section className={hrCard + " mb-4"} aria-label="Weekend duty awaiting approval">
      <h2 className="font-bold">Weekend duty awaiting approval <span className="ml-1 rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">{weekendDuty.length}</span></h2>
      <ul className="mt-2 divide-y">
        {weekendDuty.map(day => <li key={day.employee_record_id + day.work_date} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span><strong>{day.full_name || day.employee_number}</strong> · {day.work_date} · In {new Intl.DateTimeFormat("en", { timeStyle: "short", timeZone: day.timezone }).format(new Date(day.check_in))}</span>
          <form action={approveWeekendOvertimeAction}>
            <input type="hidden" name="employee_record_id" value={day.employee_record_id} />
            <input type="hidden" name="work_date" value={day.work_date} />
            <button className={hrPrimary}>Approve weekend duty</button>
          </form>
        </li>)}
      </ul>
    </section>}
    </div>
    <details id="record-employee-duty" open={params.duty_review === "1"} className={hrCard + " mb-4 scroll-mt-24"}>
      <summary className="cursor-pointer font-bold">Record verified employee duty</summary>
      <form action={recordManualDutyAction} className="mt-3 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-semibold">Employee
          <EmployeeCombobox employees={employees} defaultValue={employeeId} required className={hrField} />
        </label>
        <label className="text-sm font-semibold">Duty date
          <input type="date" name="work_date" defaultValue={params.duty_date} required className={hrField} />
        </label>
        <label className="text-sm font-semibold">Duty type
          <select name="duty_kind" defaultValue={params.duty_type === "workday_extra" ? "workday_extra" : "weekly_off"} className={hrField}>
            <option value="weekly_off">Weekend duty</option>
            <option value="workday_extra">Extra duty on a workday</option>
          </select>
        </label>
        <label className="text-sm font-semibold">Note (optional)
          <input name="duty_note" maxLength={1000} className={hrField} />
        </label>
        <button className={hrPrimary + " justify-self-start"}>Record duty</button>
      </form>
    </details>
    <AdminMonthlyAttendance employees={employees} employeeId={employeeId} month={month} monthly={monthly} grace={data.settings?.late_grace_minutes ?? 0} />
    <form action={importAttendanceCsvAction} className={`${hrCard} mb-4 flex flex-wrap items-end gap-3`}>
      <input type="hidden" name="return_to" value="/admin/hr/attendance" />
      <label className="min-w-64 flex-1 text-sm font-semibold">Import attendance CSV<input type="file" name="file" accept=".csv,text/csv" required className={hrField}/></label>
      <button className={hrPrimary}>Import CSV</button>
      <p className="w-full text-xs text-[var(--muted-text)]">Headers: employee_number, work_date, status, check_in, check_out, timezone, notes.</p>
    </form>
    <div className="grid gap-4 xl:grid-cols-[1fr_2fr]">
      <form action={recordAttendanceAction} className={hrCard}>
        <input type="hidden" name="return_to" value="/admin/hr/attendance" />
        <h2 className="font-semibold">Record attendance</h2>
        <label className="mt-3 block text-sm font-semibold">Employee<EmployeeCombobox employees={employees} required className={hrField}/></label>
        <AttendanceTimeFields defaultWorkDate={date} fieldClass={hrField} />
        <label className="mt-3 block text-sm font-semibold">Status<select name="status" className={hrField}>{attendanceStatuses.map((status)=><option key={status} value={status}>{status.replaceAll("_"," ")}</option>)}</select></label>
        <label className="mt-3 block text-sm font-semibold">Notes<textarea name="notes" className={hrField}/></label>
        <button className={`${hrPrimary} mt-4`}>Save attendance</button>
      </form>
      <section className={hrCard}>
        <form className="mb-3 flex items-end gap-3"><label className="text-sm font-semibold">Work date<input type="date" name="date" defaultValue={date} className={hrField}/></label><button className={hrPrimary}>View date</button></form>
        <form action={deleteAttendanceAction}>
          <input type="hidden" name="return_to" value={`/admin/hr/attendance?date=${date}`} />
          {deletionMode.permanentEnabled && data.rows.length ? <div className="mb-3 flex justify-end"><ConfirmSubmitButton confirmation="Permanently delete the selected attendance records? This cannot be undone." className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 font-semibold text-red-700">Delete selected attendance</ConfirmSubmitButton></div> : null}
          <div className="overflow-x-auto"><table className="w-full min-w-[960px] text-left text-sm"><thead><tr>{deletionMode.permanentEnabled ? <th className="w-10 p-2"><span className="sr-only">Select</span></th> : null}<th className="p-2">Employee</th><th>Status</th><th>Check in</th><th>Arrival</th><th>Check out</th><th>Departure</th><th>Timezone</th><th>Source</th></tr></thead><tbody>{data.rows.map((row)=>{const employee=relation(row.hr_employee_records);const person=employee?relation(employee.profiles):null;const employeeName=person?.full_name||employee?.employee_number||row.work_date;return <tr key={row.id} className="border-t">{deletionMode.permanentEnabled ? <td className="p-2"><input type="checkbox" name="attendance_ids" value={row.id} aria-label={`Select attendance for ${employeeName}`}/></td> : null}<td className="p-2">{employeeName}</td><td className="capitalize">{row.status.replaceAll("_"," ")}</td><td>{row.check_in?new Date(row.check_in).toLocaleTimeString("en",{timeZone:row.timezone}):"—"}</td><td>{formatAttendanceVariance(row.check_in_variance_minutes,data.settings?.late_grace_minutes)}</td><td>{row.check_out?new Date(row.check_out).toLocaleTimeString("en",{timeZone:row.timezone}):"—"}</td><td>{formatAttendanceVariance(row.check_out_variance_minutes)}</td><td>{row.timezone}</td><td>{row.source}</td></tr>})}</tbody></table>{!data.rows.length?<p className="p-8 text-center text-[var(--muted-text)]">No attendance records for this date.</p>:null}</div>
        </form>
      </section>
    </div>
  </HrPage>;
}
