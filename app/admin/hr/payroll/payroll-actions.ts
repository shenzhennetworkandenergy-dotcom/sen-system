"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireHrAdmin } from "@/lib/hr/admin";
import { validateEmployeeDocuments } from "@/lib/hr/documents";
import { assertPayrollStatusTransition, type PayrollStatus } from "@/lib/hr/payroll-receivables";
import type { PayrollAutofill, PayrollQuote } from "@/lib/hr/payroll-autofill";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const uuid = (value: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error("Choose a valid employee or payroll record.");
  return value;
};
// Decimal strings go to PostgreSQL unchanged. Never round an untrusted value
// differently in the browser/server, or convert large money through JS floats.
const money = (value: string) => {
  if (!/^\d{1,14}(\.\d{1,2})?$/.test(value)) throw new Error("Enter a nonnegative amount with at most two decimal places.");
  return value;
};
const optionalMoney = (value: string) => value.trim() ? money(value.trim()) : null;
const date = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Choose a valid date.");
  return value;
};

export async function completePayrollException(form: FormData) {
  const { profile } = await requireHrAdmin();
  const note = field(form, "review_note");
  if (!note || note.length > 500) redirect("/admin/hr/payroll?pending=1&error=Enter+a+review+note.");
  const { error } = await createSupabaseAdminClient().rpc("complete_payroll_exception_v1", {
    actor_profile_id: profile.id, salary_month: date(field(form, "month")),
    employee_id: uuid(field(form, "employee_id")), review_note: note,
  });
  revalidatePath("/admin/hr/payroll");
  revalidatePath("/admin");
  redirect("/admin/hr/payroll?pending=1&" + (error ? "error=Unable+to+complete+this+review." : "success=Review+completed.+No+payment+was+made."));
}

export async function getPayrollAutofillAction(employeeId: string): Promise<PayrollAutofill> {
  const { profile } = await requireHrAdmin();
  const { data, error } = await createSupabaseAdminClient().rpc("hr_payroll_autofill_v1", {
    actor_profile_id: profile.id, requested_employee_id: uuid(employeeId),
  });
  if (error) throw new Error(error.message);
  return data as PayrollAutofill;
}

export async function getPayrollQuoteAction(input: {
  employeeId: string; effective: string; currency: string; base: string;
  allowance: string; bonus: string; manual: string; lateDeduction: string; absenceDeduction: string;
  start: string; end: string; payrollId?: string;
}): Promise<PayrollQuote> {
  const { profile } = await requireHrAdmin();
  const { data, error } = await createSupabaseAdminClient().rpc("quote_hr_payroll_with_deduction_rules", {
    actor_profile_id: profile.id, requested_employee_id: uuid(input.employeeId),
    effective_date: date(input.effective), requested_currency: input.currency,
    base: money(input.base), allowance: money(input.allowance || "0"), bonus: money(input.bonus || "0"),
    manual: money(input.manual || "0"),
    manual_late: optionalMoney(input.lateDeduction),
    manual_absence: optionalMoney(input.absenceDeduction),
    excluded_payroll_id: input.payrollId ? uuid(input.payrollId) : null,
    period_start: date(input.start), period_end: date(input.end),
  });
  if (error) throw new Error(error.message);
  return data as PayrollQuote;
}

export async function saveAttendanceDeductionRuleAction(form: FormData) {
  const { profile } = await requireHrAdmin();
  const employee = field(form,"employee_record_id");
  const month = field(form,"effective_month");
  const query = new URLSearchParams({ employee, month });
  let error: string | null = null;
  try {
    if (!/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(month)) throw new Error("Choose a valid salary month.");
    const lateMode = field(form,"late_mode");
    const absenceMode = field(form,"absence_mode");
    const modes = ["none","fixed","daily_rate"];
    if (!modes.includes(lateMode) || !modes.includes(absenceMode)) throw new Error("Choose a deduction method.");
    const lateEvery = Number(field(form,"late_every"));
    if (lateMode !== "none" && (!Number.isInteger(lateEvery) || lateEvery<1 || lateEvery>2147483647)) {
      throw new Error("Enter the number of late days per deduction.");
    }
    const result = await createSupabaseAdminClient().rpc("save_hr_attendance_deduction_rule", {
      actor_profile_id: profile.id, requested_employee_id: uuid(employee), requested_month: month + "-01",
      requested_late_every: lateMode === "none" ? null : lateEvery, requested_late_mode: lateMode,
      requested_late_amount: lateMode === "fixed" ? money(field(form,"late_amount")) : null,
      requested_absence_mode: absenceMode,
      requested_absence_amount: absenceMode === "fixed" ? money(field(form,"absence_amount")) : null,
    });
    if (result.error) throw new Error(result.error.code === "P0001" ? result.error.message : "Unable to save attendance deduction rules.");
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Unable to save attendance deduction rules.";
  }
  query.set(error ? "error" : "success",error ?? "Attendance deduction rules saved.");
  revalidatePath("/admin/hr/payroll");
  revalidatePath("/admin/hr/payroll/attendance-deduction-rules");
  redirect("/admin/hr/payroll/attendance-deduction-rules?" + query);
}

export async function savePayrollDraftV1(form: FormData) {
  const { profile } = await requireHrAdmin();
  let message = "Draft payroll saved. No repayment was posted."; let kind = "success";
  try {
    if (form.get("effective_date_confirmed") !== "on") throw new Error("Explicitly confirm the payment effective date.");
    const { error } = await createSupabaseAdminClient().rpc("save_hr_payroll_draft_with_attendance", {
      actor_profile_id: profile.id, requested_employee_id: uuid(field(form, "employee_record_id")),
      requested_start: date(field(form, "period_start")), requested_end: date(field(form, "period_end")),
      requested_base: money(field(form, "base_salary")), requested_allowance: money(field(form, "allowance") || "0"),
      requested_bonus: money(field(form, "bonus") || "0"), requested_manual: money(field(form, "deduction") || "0"),
      requested_late_deduction: optionalMoney(field(form, "late_deduction")),
      requested_absence_deduction: optionalMoney(field(form, "absence_deduction")),
      requested_currency: field(form, "currency"), requested_effective: date(field(form, "payment_effective_date")), date_confirmed: true,
      requested_notes: field(form, "notes") || null, requested_payroll_id: field(form, "payroll_id") ? uuid(field(form, "payroll_id")) : null,
      expected_updated_at: field(form, "expected_updated_at") || null,
    });
    if (error) throw new Error(error.message);
  } catch (error) { kind = "error"; message = error instanceof Error ? error.message : "Unable to save payroll."; }
  revalidatePath("/admin/hr/payroll");
  redirect(`/admin/hr/payroll?${kind}=${encodeURIComponent(message)}`);
}

export async function changePayrollStatusV1(form: FormData) {
  const { profile } = await requireHrAdmin();
  let kind = "success"; let message = "Payroll updated.";
  try {
    const id = uuid(field(form, "payroll_id")); const status = field(form, "status") as PayrollStatus;
    if (status !== "approved" && status !== "cancelled") throw new Error("Use Mark paid to attach payment proof.");
    const db = createSupabaseAdminClient();
    const current = await db.from("hr_payroll_records").select("status").eq("id", id).single();
    if (current.error) throw new Error("Unable to load payroll.");
    assertPayrollStatusTransition(current.data.status, status);
    const result = status === "approved"
        ? await db.rpc("confirm_hr_payroll_approval_v1", { actor_profile_id: profile.id, requested_payroll_id: id,
          confirmed_date: date(field(form, "payment_effective_date")), date_confirmed: form.get("effective_date_confirmed") === "on", expected_updated_at: field(form, "expected_updated_at") || null })
        : await db.rpc("cancel_hr_payroll_v1", { actor_profile_id: profile.id, requested_payroll_id: id });
    if (result.error) throw new Error(result.error.message);
    message = `Payroll marked ${status}.`;
  } catch (error) { kind = "error"; message = error instanceof Error ? error.message : "Unable to update payroll."; }
  revalidatePath("/admin/hr/payroll");
  redirect(`/admin/hr/payroll?${kind}=${encodeURIComponent(message)}`);
}

export async function markPayrollPaidAction(_previous: { error?: string }, form: FormData) {
  const { profile } = await requireHrAdmin();
  const db = createSupabaseAdminClient();
  const bucket = db.storage.from("hr-documents");
  const paths: string[] = [];
  let canRemoveUploads = true;
  try {
    const payrollId = uuid(field(form, "payroll_id"));
    const files = form.getAll("payment_proofs").filter((file): file is File => file instanceof File && Boolean(file.name));
    if (!files.length) throw new Error("Attach payment proof before marking payroll paid.");
    const documents = validateEmployeeDocuments(files);
    const current = await db.from("hr_payroll_records").select("status").eq("id", payrollId).maybeSingle();
    if (current.error || current.data?.status !== "approved") throw new Error("Only approved payroll can be marked paid. Refresh the record.");

    const operationId = randomUUID();
    const proofs = [];
    for (const { file, safeName } of documents) {
      const objectId = randomUUID();
      const path = `payroll/${payrollId}/${operationId}/${objectId}`;
      paths.push(path);
      const result = await bucket.upload(path, file, { contentType: file.type, upsert: false });
      if (result.error) throw new Error(`Could not upload ${safeName}. Try again.`);
      proofs.push({ object_id: objectId, file_name: safeName, content_type: file.type, byte_size: file.size });
    }
    // A transport failure can hide a committed transaction. Keep its private
    // objects unless PostgreSQL explicitly confirms the transaction was rejected.
    canRemoveUploads = false;
    const { error } = await db.rpc("mark_hr_payroll_paid_with_receivables_and_proofs", {
      actor_profile_id: profile.id,
      requested_payroll_id: payrollId,
      requested_operation_id: operationId,
      requested_proofs: proofs,
    });
    if (error) {
      canRemoveUploads = /^(?:P0001|(?:22|23)[0-9A-Z]{3})$/.test(error.code ?? "");
      throw new Error(canRemoveUploads ? error.message : "Could not confirm payroll status. Refresh before trying again.");
    }
  } catch (error) {
    if (canRemoveUploads && paths.length) await bucket.remove(paths).catch(() => {});
    return { error: error instanceof Error ? error.message : "Unable to mark payroll paid." };
  }

  revalidatePath("/admin/hr/payroll");
  redirect("/admin/hr/payroll?success=Payroll%20marked%20paid%20and%20payment%20proof%20saved.");
}
