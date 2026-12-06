export function payrollVoucherNumber(periodEnd: string, payrollId: string) {
  return `SPV-${periodEnd.replaceAll("-", "")}-${payrollId.replaceAll("-", "").slice(0, 8).toUpperCase()}`;
}
export type PayrollVoucherLoan = {
  reference: string;
  category: string;
  currency: string;
  original_amount: number;
  installment_number: number | null;
  due_date: string | null;
  installment_amount: number | null;
  deduction: number;
  before: number;
  after: number;
  total_installments: number;
  remaining_installments: number;
  stale: boolean;
};

export type PayrollVoucherAttendance = {
  schedule_complete: boolean;
  working_days: number;
  regular_duty_days: number;
  weekly_off_days: number;
  weekly_off_duty_days: number;
  approved_weekly_off_duty_days: number;
  late_days: number;
  absent_days: number;
  leave_days: number;
  unrecorded_days: number;
  captured_at_payment: boolean;
};

export function weekendDutyDates(notes: string | null) {
  return notes?.split(", ").filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) ?? [];
}
