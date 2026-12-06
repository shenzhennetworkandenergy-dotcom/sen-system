import { connection } from "next/server";
import { AttendanceClockControls } from "@/components/hr/AttendanceClockControls";
import { EmployeeAttendanceMonthlyCalendar } from "@/components/hr/EmployeeAttendanceMonthlyCalendar";
import { EmployeeHrShell } from "@/components/hr/EmployeeHrShell";
import { routes } from "@/lib/constants/routes";
import { resolveAttendanceWorkDate } from "@/lib/hr/attendance";
import { getSelfAttendanceAvailability } from "@/lib/hr/self-attendance";
import { getEmployeeMonthlyAttendance } from "@/lib/hr/attendance-monthly.server";

export const dynamic = "force-dynamic";

export default async function EmployeeAttendancePage({ searchParams }: { searchParams: Promise<{ success?: string; error?: string; month?: string }> }) {
  await connection();
  const params = await searchParams;
  const monthly = await getEmployeeMonthlyAttendance(params.month);
  const instant = new Date().toISOString();
  const rows = monthly?.clockRows ?? [];
  const openAttendance = rows.find(row => row.check_in && !row.check_out);
  const attendance = openAttendance ?? rows.find(row => row.work_date === resolveAttendanceWorkDate(instant,row.timezone)) ?? null;
  return <EmployeeHrShell title="My attendance" subtitle="Check in, check out and review your monthly attendance." success={params.success} error={params.error}>
    {monthly ? <>
      <AttendanceClockControls {...getSelfAttendanceAvailability(attendance)} checkIn={attendance?.check_in ?? null}
        checkOut={attendance?.check_out ?? null} recordedTimezone={attendance?.timezone ?? null} />
      <div className="mb-3 flex justify-end text-sm">
        <a href={routes.employeeHrAttendanceCorrection} className="font-semibold underline">Other attendance correction</a>
      </div>
      <EmployeeAttendanceMonthlyCalendar monthly={monthly} />
    </> : <p>Your employee HR record has not been configured.</p>}
  </EmployeeHrShell>;
}
