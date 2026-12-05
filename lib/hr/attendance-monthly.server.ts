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
  const fallbackWorkDate = resolveAttendanceWorkDate(new Date().toISOString(), "Asia/Dhaka");
  if (!context.employee) {
    const month = resolveAttendanceMonth(requestedMonth, fallbackWorkDate);
    return { month, timeZone: "Asia/Dhaka", ...buildMonthlyAttendance({ month, currentWorkDate: fallbackWorkDate, hireDate: null, attendance: [], approvedLeave: [], schedules: [] }) };
  }
  return loadMonthlyAttendance(context.employee.id, context.employee.hire_date ?? null, requestedMonth);
}

export async function getAdminMonthlyAttendance(employeeId: string, requestedMonth: unknown) {
  await requireHrAdmin();
  const db = createSupabaseAdminClient();
  const { data: employee, error } = await db.from("hr_employee_records").select("hire_date")
    .eq("id", employeeId).maybeSingle();
  if (error || !employee) throw new Error("Unable to load the employee’s monthly attendance.");
  const monthly = await loadMonthlyAttendance(employeeId, employee.hire_date, requestedMonth);
  const { data: overtime, error: overtimeError } = await db.from("hr_weekend_overtime").select("work_date")
    .eq("employee_record_id", employeeId).gte("work_date", monthly.range.startDate).lte("work_date", monthly.range.endDate);
  if (overtimeError) throw new Error("Unable to load approved overtime.");
  return { ...monthly, approvedOvertime: new Set((overtime ?? []).map((row) => row.work_date)) };
}

async function loadMonthlyAttendance(employeeId: string, hireDate: string | null, requestedMonth: unknown) {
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
  const month = resolveAttendanceMonth(requestedMonth, currentWorkDate);
  const { startDate, endDate } = getAttendanceMonthRange(month);

  const [attendanceResult, leaveResult] = await Promise.all([
    db.from("hr_attendance")
      .select("id,work_date,status,check_in,check_out,timezone,check_in_variance_minutes")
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
  ]);
  if (attendanceResult.error || leaveResult.error) throw new Error("Unable to load your monthly attendance.");

  const attendance = (attendanceResult.data ?? []) as MonthlyAttendanceRow[];
  const approvedLeave = (leaveResult.data ?? []) as MonthlyLeaveRow[];
  return {
    month,
    timeZone,
    attendance,
    approvedLeave,
    schedules,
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
