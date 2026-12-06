import Link from "next/link";
import { AttendanceCalendarGrid, attendanceMonthFormat } from "@/components/hr/AttendanceCalendarGrid";
import { AttendanceLateReview } from "@/components/hr/AttendanceLateReview";
import { routes } from "@/lib/constants/routes";
import { shiftAttendanceMonth } from "@/lib/hr/attendance-monthly";
import type { getEmployeeMonthlyAttendance } from "@/lib/hr/attendance-monthly.server";

export function EmployeeAttendanceMonthlyCalendar({ monthly }: {
  monthly: NonNullable<Awaited<ReturnType<typeof getEmployeeMonthlyAttendance>>>;
}) {
  const { month, currentMonth, earliestMonth } = monthly;
  const previous = shiftAttendanceMonth(month,-1);
  const next = shiftAttendanceMonth(month,1);
  const monthHref = (target: string) => routes.employeeHrAttendance + "?month=" + target + "#monthly-attendance";
  const navClass = "rounded-lg border px-3 py-2 text-sm font-semibold";
  return <section id="monthly-attendance" className="scroll-mt-24 rounded-2xl border bg-[var(--surface)] p-3 shadow-sm sm:p-5" aria-labelledby="monthly-attendance-title">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-semibold text-[var(--muted-text)]">Monthly attendance</p>
        <h2 id="monthly-attendance-title" className="text-xl font-bold">
          {attendanceMonthFormat.format(new Date(month + "-01T00:00:00Z"))}
        </h2>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="Attendance month navigation">
        {(!earliestMonth || previous>=earliestMonth) && <Link className={navClass} href={monthHref(previous)}>Previous month</Link>}
        {month < currentMonth && <>
          <Link className={navClass} href={monthHref(next)}>Next month</Link>
          <Link className={navClass} href={monthHref(currentMonth)}>Current month</Link>
        </>}
      </nav>
    </div>
    <AttendanceCalendarGrid monthly={monthly} grace={monthly.grace} pendingFuture
      renderAction={day => day.status === "late" && <AttendanceLateReview workDate={day.date} review={day.review} />} />
  </section>;
}
