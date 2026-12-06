// Serializable DTOs only. The database is authoritative for dates and money.
export type PayrollAutofill = {
  employee_id: string;
  base_salary: number | null;
  currency: string;
  period_start?: string;
  period_end?: string;
  review_reason: string | null;
  salary_review: string | null;
};
export type PayrollInstallment = {
  account_id: string;
  reference: string;
  category: string;
  installment_id: string;
  installment_number: number;
  due_date: string;
  original_amount: number;
  amount: number;
  outstanding: number;
  effective_date: string;
};
export type PayrollQuote = {
  installments: PayrollInstallment[];
  overtime: number;
  overtime_dates: string | null;
  automatic: number;
  manual: number;
  attendance_deductions: number;
  attendance: AttendanceDeductionBreakdown | null;
  deductions: number;
  gross: number;
  net: number;
  effective_date: string;
};
export type AttendanceDeductionMode = "none" | "fixed" | "daily_rate";
export type AttendanceDeductionRule = {
  currency: string;
  effective_from: string;
  late_every: number | null;
  late_mode: AttendanceDeductionMode;
  late_amount: number | null;
  absence_mode: AttendanceDeductionMode;
  absence_amount: number | null;
};
export type AttendanceDeductionBreakdown = {
  rule: AttendanceDeductionRule;
  review_reason: string | null;
  late_days: number;
  pending_late_days: number;
  absent_days: number;
  scheduled_workdays: number;
  daily_rate: number;
  late_units: number;
  late_deduction: number;
  absence_deduction: number;
};
export type PayrollDraftValues = {
  id: string;
  employeeId: string;
  start: string;
  end: string;
  effective: string;
  base: string;
  allowance: string;
  bonus: string;
  manual: string;
  lateDeduction: string;
  absenceDeduction: string;
  currency: string;
  notes: string;
  updatedAt: string;
};

export type MonthlyPayrollRun = {
  period_start: string;
  scheduled_for: string;
  outcomes: {
    employee_id: string;
    payroll_id: string | null;
    status: "generated" | "existing" | "needs_review";
    reason: string | null;
  }[];
};
