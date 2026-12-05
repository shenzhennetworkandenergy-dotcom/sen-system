import { approveWeekendOvertimeAction } from "@/app/admin/hr/hr-actions";
import { EmployeeCombobox } from "@/components/hr/EmployeeCombobox";
import { hrCard, hrField, hrPrimary, relation } from "@/components/hr/HrPage";
import type { getAdminMonthlyAttendance } from "@/lib/hr/attendance-monthly.server";
import type { EmployeeOption } from "@/lib/hr/form-options";

const statuses = {
  present: { label: "Present", tone: "bg-emerald-700 text-white" },
  absent: { label: "Absent", tone: "bg-red-700 text-white" },
  late: { label: "Late", tone: "bg-amber-300 text-amber-950" },
  leave: { label: "Leave", tone: "bg-violet-700 text-white" },
  weekend: { label: "Weekend", tone: "bg-slate-600 text-white" },
  vacation: { label: "Vacation", tone: "bg-blue-700 text-white" },
  overtime: { label: "Overtime", tone: "bg-teal-700 text-white" },
  holiday: { label: "Holiday", tone: "bg-indigo-700 text-white" },
  not_recorded: { label: "Not recorded", tone: "border border-slate-200 bg-slate-50 text-slate-700" },
  recorded: { label: "Other recorded", tone: "bg-cyan-100 text-cyan-950" },
} as const;

type CalendarStatus = keyof typeof statuses;
type MonthlyAttendance = Awaited<ReturnType<typeof getAdminMonthlyAttendance>>;

const punchStatuses = new Set(["present", "late", "half_day", "remote", "overtime", "holiday_overtime"]);
const monthFormat = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });

function calendarDays(monthly: MonthlyAttendance, grace: number) {
  const punches = new Map(monthly.attendance.map((row) => [row.work_date, row]));
  const offDays = new Set(monthly.schedules.filter((schedule) => !schedule.is_working).map((schedule) => schedule.weekday));
  const vacations = monthly.approvedLeave.filter((leave) => {
    const code = relation(leave.hr_leave_types)?.code ?? leave.leave_type?.toUpperCase();
    return code === "ANNUAL" || code === "VACATION";
  });

  return monthly.days.map((day) => {
    const workDate = new Date(`${day.date}T00:00:00Z`);
    const row = punches.get(day.date);
    const approved = monthly.approvedOvertime.has(day.date);
    const isOffDay = offDays.has(workDate.getUTCDay());
    const canApprove = Boolean(!approved && !day.isFuture && isOffDay && row?.check_in && punchStatuses.has(row.status));
    const late = row?.status === "late" || (row?.check_in_variance_minutes ?? 0) > grace;
    const originalStatus = day.status;
    const isLeave = originalStatus === "leave" || originalStatus === "paid_leave" || originalStatus === "unpaid_leave";
    const vacation = isLeave && vacations.some((leave) => leave.start_date <= day.date && leave.end_date >= day.date);

    let status: CalendarStatus = isLeave ? "leave" : originalStatus;
    if (approved) status = "overtime";
    else if (isOffDay) status = "weekend";
    else if (vacation) status = "vacation";
    else if (late && day.status === "present") status = "late";

    const label = status === "recorded" ? day.statusLabel : statuses[status].label;
    const time = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", timeZone: row?.timezone || monthly.timeZone });
    return {
      ...day, status, label, canApprove, weekday: weekdayFormat.format(workDate),
      checkIn: row?.check_in ? time.format(new Date(row.check_in)) : null,
      checkOut: row?.check_out ? time.format(new Date(row.check_out)) : null,
    };
  });
}

function AttendanceCalendar({ monthly, employeeId, grace }: { monthly: MonthlyAttendance; employeeId: string; grace: number }) {
  const days = calendarDays(monthly, grace);
  const totals = new Map<string, number>();
  for (const day of days) totals.set(day.status, (totals.get(day.status) ?? 0) + 1);
  const monthLabel = monthFormat.format(new Date(`${monthly.month}-01T00:00:00Z`));

  return <div className="mt-6">
    <h3 className="mb-3 text-xl font-bold">{monthLabel}</h3>
    <dl className="mb-5 flex flex-wrap gap-2" aria-label="Monthly attendance totals">
      {Object.entries(statuses).map(([status, { label, tone }]) => {
        const count = totals.get(status) ?? 0;
        if (!count && (status === "holiday" || status === "recorded" || status === "not_recorded")) return null;
        return <div key={status} className={`flex min-w-32 flex-1 items-center justify-between gap-2 rounded-xl px-3 py-2 ${tone}`}>
          <dt className="text-sm font-semibold">{label}</dt>
          <dd className="text-lg font-bold tabular-nums">{count}<span className="sr-only"> days</span></dd>
        </div>;
      })}
    </dl>
    <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-label="Attendance calendar">
      {days.map((day) => <li key={day.date} aria-label={`${day.date}, ${day.label}`}
        className={`flex min-h-28 min-w-0 flex-col rounded-2xl p-3 sm:p-4 ${statuses[day.status].tone}`}>
        <div className="flex items-baseline justify-between gap-2">
          <time dateTime={day.date} className="text-2xl font-bold leading-none tabular-nums sm:text-3xl">{day.day}</time>
          <span className="text-xs font-semibold">{day.weekday}</span>
        </div>
        <strong className="mt-2 text-base capitalize leading-tight">{day.label}</strong>
        {day.status === "leave" && day.statusLabel !== day.label && <p className="mt-1 text-xs">{day.statusLabel}</p>}
        {(day.checkIn || day.checkOut) && <p className="mt-1 flex flex-wrap gap-x-2 text-xs">
          {day.checkIn && <span>In {day.checkIn}</span>}{day.checkOut && <span>Out {day.checkOut}</span>}
        </p>}
        {day.canApprove && <form action={approveWeekendOvertimeAction} className="mt-auto pt-2">
          <input type="hidden" name="employee_record_id" value={employeeId} />
          <input type="hidden" name="work_date" value={day.date} />
          <button className="w-full rounded-lg bg-white px-2 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
            aria-label={`Approve overtime for ${day.date}`}>Approve overtime</button>
        </form>}
      </li>)}
    </ol>
  </div>;
}

export function AdminMonthlyAttendance({ employees, employeeId, month, monthly, grace }: {
  employees: EmployeeOption[];
  employeeId: string;
  month: string;
  monthly: MonthlyAttendance | null;
  grace: number;
}) {
  return <section id="monthly-attendance" className={`${hrCard} relative z-20 mb-4 scroll-mt-24`}>
    <h2 className="text-lg font-bold">Attendance Calendar</h2>
    <form action="/admin/hr/attendance#monthly-attendance" className="mt-3 flex flex-wrap items-end gap-3">
      <label className="min-w-56 flex-1 text-sm font-semibold">Employee
        <EmployeeCombobox employees={employees} name="employee" defaultValue={employeeId} required className={hrField} />
      </label>
      <label className="text-sm font-semibold">Month<input type="month" name="month" defaultValue={month} required className={hrField} /></label>
      <button className={hrPrimary}>Show attendance</button>
    </form>
    {monthly && <AttendanceCalendar monthly={monthly} employeeId={employeeId} grace={grace} />}
  </section>;
}
