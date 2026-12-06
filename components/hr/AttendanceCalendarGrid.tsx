import { relation } from "@/components/hr/HrPage";
import type { getAdminMonthlyAttendance } from "@/lib/hr/attendance-monthly.server";
import type { ReactNode } from "react";

const statuses = {
  present: { label: "Present", tone: "bg-emerald-700 text-white" },
  absent: { label: "Absent", tone: "bg-red-700 text-white" },
  late: { label: "Late", tone: "bg-amber-300 text-amber-950" },
  leave: { label: "Leave", tone: "bg-violet-700 text-white" },
  weekend: { label: "Weekend", tone: "bg-slate-600 text-white" },
  vacation: { label: "Vacation", tone: "bg-blue-700 text-white" },
  weekend_approved: { label: "Weekend duty approved", tone: "bg-teal-700 text-white" },
  weekend_review: { label: "Weekend duty pending", tone: "bg-cyan-100 text-cyan-950" },
  extra_duty: { label: "Extra duty recorded", tone: "bg-cyan-100 text-cyan-950" },
  holiday: { label: "Holiday", tone: "bg-indigo-700 text-white" },
  pending: { label: "Pending", tone: "border border-slate-200 bg-slate-50 text-slate-600" },
  not_recorded: { label: "Not recorded", tone: "border border-slate-200 bg-slate-50 text-slate-700" },
  recorded: { label: "Other recorded", tone: "bg-cyan-100 text-cyan-950" },
} as const;

type CalendarStatus = keyof typeof statuses;
type MonthlyAttendance = Awaited<ReturnType<typeof getAdminMonthlyAttendance>>;

const punchStatuses = new Set(["present", "late", "half_day", "remote", "overtime", "holiday_overtime"]);
export const attendanceMonthFormat = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });

function calendarDays(monthly: MonthlyAttendance, grace: number, pendingFuture: boolean) {
  const punches = new Map(monthly.attendance.map((row) => [row.work_date, row]));
  const offDays = new Set(monthly.schedules.filter((schedule) => !schedule.is_working).map((schedule) => schedule.weekday));
  const vacations = monthly.approvedLeave.filter((leave) => {
    const code = relation(leave.hr_leave_types)?.code ?? leave.leave_type?.toUpperCase();
    return code === "ANNUAL" || code === "VACATION";
  });

  return monthly.days.map((day) => {
    const workDate = new Date(day.date + "T00:00:00Z");
    const row = punches.get(day.date);
    const duty = monthly.approvedDuty.get(day.date);
    const approved = duty?.duty_kind === "weekly_off";
    const isOffDay = row?.scheduled_weekly_off ?? offDays.has(workDate.getUTCDay());
    const canApprove = Boolean(!approved && !day.isFuture && isOffDay && row?.check_in && punchStatuses.has(row.status));
    const review = monthly.lateReviews.get(day.date);
    const late = review !== "approved" && (row?.status === "late" || (row?.check_in_variance_minutes ?? 0) > grace);
    const originalStatus = day.status;
    const isLeave = originalStatus === "leave" || originalStatus === "paid_leave" || originalStatus === "unpaid_leave";
    const vacation = isLeave && vacations.some((leave) => leave.start_date <= day.date && leave.end_date >= day.date);

    let status: CalendarStatus = isLeave ? "leave" : originalStatus;
    if (pendingFuture && day.isFuture) status = "pending";
    else if (approved) status = "weekend_approved";
    else if (canApprove) status = "weekend_review";
    else if (isOffDay) status = "weekend";
    else if (vacation) status = "vacation";
    else if (late && row && punchStatuses.has(row.status)) status = "late";
    else if (duty?.duty_kind === "workday_extra" && status === "not_recorded") status = "extra_duty";

    const label = status === "recorded" ? day.statusLabel : statuses[status].label;
    const time = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", timeZone: row?.timezone || monthly.timeZone });
    return {
      ...day, status, label, canApprove, review, duty, weekday: weekdayFormat.format(workDate),
      checkIn: row?.check_in && status !== "pending" ? time.format(new Date(row.check_in)) : null,
      checkOut: row?.check_out && status !== "pending" ? time.format(new Date(row.check_out)) : null,
    };
  });
}

export type AttendanceCalendarCard = ReturnType<typeof calendarDays>[number];

export function AttendanceCalendarGrid({ monthly, grace, pendingFuture = false, renderAction }: {
  monthly: MonthlyAttendance; grace: number; pendingFuture?: boolean;
  renderAction?: (day: AttendanceCalendarCard) => ReactNode;
}) {
  const days = calendarDays(monthly, grace, pendingFuture);
  const totals = new Map<CalendarStatus, number>();
  for (const day of days) totals.set(day.status, (totals.get(day.status) ?? 0) + 1);

  return <>
    <dl className="mb-4 flex flex-wrap gap-2" aria-label="Monthly attendance totals">
      {(Object.keys(statuses) as CalendarStatus[]).map((status) => {
        const {label,tone} = statuses[status];
        const count = totals.get(status) ?? 0;
        if (status === "weekend_approved" || status === "extra_duty") return null;
        if (!count && ["holiday","recorded","not_recorded","pending","weekend_review"].includes(status)) return null;
        return <div key={status} className={'flex min-w-24 flex-1 items-center justify-between gap-2 rounded-xl px-3 py-2 ' + tone}>
          <dt className="text-sm font-semibold">{label}</dt>
          <dd className="text-lg font-bold tabular-nums">{count}<span className="sr-only"> days</span></dd>
        </div>;
      })}
    </dl>
    <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-label="Attendance calendar">
      {days.map((day) => <li key={day.date} aria-label={day.date + ", " + day.label}
        className={'flex min-h-28 min-w-0 flex-col rounded-2xl p-3 sm:p-4 ' + statuses[day.status].tone}>
        <div className="flex items-baseline justify-between gap-2">
          <time dateTime={day.date} className="text-2xl font-bold leading-none tabular-nums sm:text-3xl">{day.day}</time>
          <span className="text-xs font-semibold">{day.weekday}</span>
        </div>
        <strong className="mt-2 text-base leading-tight">{day.label}</strong>
        {day.status === "leave" && day.statusLabel !== day.label && <p className="mt-1 text-xs">{day.statusLabel}</p>}
        {day.status === "pending" && <p className="mt-1 text-xs">Future date</p>}
        {(day.checkIn || day.checkOut) && <p className="mt-1 flex flex-wrap gap-x-2 text-xs">
          {day.checkIn && <span>In {day.checkIn}</span>}{day.checkOut && <span>Out {day.checkOut}</span>}
        </p>}
        {day.review === "approved" && <p className="mt-1 text-xs font-semibold">Late excused</p>}
        {day.status === "weekend_approved" && day.duty?.recorded_source === "admin" && <p className="mt-1 text-xs">Recorded by admin</p>}
        {day.duty?.duty_kind === "workday_extra" && day.status !== "extra_duty" && <p className="mt-1 text-xs font-semibold">Extra duty recorded</p>}
        {renderAction?.(day)}
      </li>)}
    </ol>
  </>;
}
