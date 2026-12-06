import "server-only";

import { resolveAttendanceWorkDate } from "@/lib/hr/attendance";
import {
  buildMonthlyAttendance,
  getAttendanceMonthRange,
  resolveAttendanceMonth,
  type MonthlyAttendanceRow,
  type MonthlyLeaveRow,
  type MonthlyScheduleRow,
} from "@/lib/hr/attendance-monthly";
import { requireHrAdmin } from "@/lib/hr/admin";
import { requireEmployeeHrRecord } from "@/lib/hr/self-service";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function getEmployeeMonthlyAttendance(requestedMonth: unknown) {
  const context = await requireEmployeeHrRecord();
  if (!context.employee) return null;
  return loadMonthlyAttendance(context.employee.id, context.employee.hire_date ?? null, requestedMonth, true);
}

export async function getAdminMonthlyAttendance(employeeId: string, requestedMonth: unknown) {
  await requireHrAdmin();
  const db = createSupabaseAdminClient();
  const { data: employee, error } = await db.from("hr_employee_records").select("hire_date")
    .eq("id", employeeId).maybeSingle();
  if (error || !employee) throw new Error("Unable to load the employee’s monthly attendance.");
  return loadMonthlyAttendance(employeeId, employee.hire_date, requestedMonth);
}

async function loadMonthlyAttendance(employeeId: string, hireDate: string | null, requestedMonth: unknown, employeeView = false) {
  const db = createSupabaseAdminClient();
  const scheduleResult = await db
    .from("hr_employee_work_schedules")
    .select("weekday,is_working,timezone")
    .eq("employee_record_id", employeeId)
    .order("weekday");
  if (scheduleResult.error) throw new Error("Unable to load your attendance schedule.");
  const schedules = (scheduleResult.data ?? []) as MonthlyScheduleRow[];
  const timeZone = schedules[0]?.timezone ?? "Asia/Dhaka";
  const currentWorkDate = resolveAttendanceWorkDate(new Date().toISOString(), timeZone);
  const currentMonth = currentWorkDate.slice(0, 7);
  const earliestMonth = hireDate?.slice(0, 7) || null;
  const requested = resolveAttendanceMonth(requestedMonth, currentWorkDate);
  const month = employeeView && (requested > currentMonth || (earliestMonth && requested < earliestMonth))
    ? currentMonth : requested;
  const { startDate, endDate } = getAttendanceMonthRange(month);
  const previousDate = new Date(currentWorkDate + "T00:00:00Z");
  previousDate.setUTCDate(previousDate.getUTCDate() - 1);
  const attendanceColumns = "id,work_date,status,check_in,check_out,timezone,check_in_variance_minutes,scheduled_weekly_off";

  const [attendanceResult, leaveResult, overtime, reviews, settings, clock] = await Promise.all([
    db.from("hr_attendance")
      .select(attendanceColumns)
      .eq("employee_record_id", employeeId)
      .gte("work_date", startDate)
      .lte("work_date", endDate)
      .order("work_date"),
    db.from("hr_leave_requests")
      .select("id,leave_type,start_date,end_date,status,hr_leave_types(name,code,is_paid)")
      .eq("employee_record_id", employeeId)
      .eq("status", "approved")
      .lte("start_date", endDate)
      .gte("end_date", startDate)
      .order("start_date"),
    db.from("hr_weekend_overtime").select("work_date,duty_kind,recorded_source").eq("employee_record_id", employeeId)
      .gte("work_date", startDate).lte("work_date", endDate),
    db.from("hr_attendance_correction_requests").select("work_date,status,request_kind")
      .eq("employee_record_id", employeeId).gte("work_date", startDate).lte("work_date", endDate)
      .or("status.eq.pending,request_kind.eq.late_review").order("created_at", { ascending: false }),
    employeeView ? db.from("hr_settings").select("late_grace_minutes").eq("id",true).maybeSingle() : { data: null, error: null },
    employeeView ? db.from("hr_attendance").select(attendanceColumns).eq("employee_record_id", employeeId)
      .gte("work_date", previousDate.toISOString().slice(0, 10)).lte("work_date", currentWorkDate)
      .order("work_date", { ascending: false }) : { data: [], error: null },
  ]);
  if ([attendanceResult, leaveResult, overtime, reviews, settings, clock].some((result) => result.error)) {
    throw new Error("Unable to load monthly attendance.");
  }

  const attendance = (attendanceResult.data ?? []) as MonthlyAttendanceRow[];
  const approvedLeave = (leaveResult.data ?? []) as MonthlyLeaveRow[];
  const lateReviews = new Map<string, string>();
  for (const row of reviews.data ?? []) {
    const current = lateReviews.get(row.work_date);
    if (row.status === "approved" || (row.status === "pending" && current !== "approved") || !current) {
      lateReviews.set(row.work_date, row.status);
    }
  }
  return {
    month,
    currentMonth,
    earliestMonth,
    grace: settings.data?.late_grace_minutes ?? 0,
    clockRows: (clock.data ?? []) as MonthlyAttendanceRow[],
    timeZone,
    attendance,
    approvedLeave,
    schedules,
    approvedDuty: new Map((overtime.data ?? []).map((row) => [row.work_date, row])),
    lateReviews,
    ...buildMonthlyAttendance({
      month,
      currentWorkDate,
      hireDate,
      attendance,
      approvedLeave,
      schedules,
    }),
  };
}
