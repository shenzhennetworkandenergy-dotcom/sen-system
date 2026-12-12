"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireAllPermissions } from "@/lib/auth/permissions";
import { routes } from "@/lib/constants/routes";
import {
  ADMIN_RECRUITMENT_PERMISSION, adminRecruitmentApplicationHref,
  requireAdminRecruitmentAccess, type RecruitmentEmployeeStatus,
} from "@/lib/hr/admin-recruitment";
import { hrSignatureType, recruitmentAdminPath, withSignedRecruitmentPdf } from "@/lib/hr/recruitment-signatures";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function showError(path: string, message: string, assignActive = false): never {
  const query = new URLSearchParams({ error: message });
  if (assignActive) query.set("onboarding", "active");
  redirect(`${path}?${query}#hr-review`);
}

async function openActiveEmployeeList(employeeId: string | null, applicationPath: string) {
  if (!employeeId) showError(applicationPath, "The approved application has no linked employee record.", true);
  const result = await createSupabaseAdminClient().from("hr_employee_records")
    .select("employee_number").eq("id", employeeId).eq("employment_status", "active")
    .is("archived_at", null).maybeSingle();
  if (result.error || !result.data) {
    showError(applicationPath, "Review the linked employee record before opening the Active Employees list.", true);
  }
  const query = new URLSearchParams({
    status: "active",
    q: result.data.employee_number,
    success: "Employee assigned to the Active Employees list.",
  });
  redirect(`${routes.adminHrEmployees}?${query}`);
}

export async function verifyRecruitmentApplicationAction(id: string, form: FormData) {
  const { profile } = await requireAdminRecruitmentAccess();
  const path = adminRecruitmentApplicationHref(id);
  if (form.get("verified") !== "yes") showError(path, "Confirm that you reviewed the signed application.");
  const result = await createSupabaseAdminClient().rpc("verify_hr_recruitment_job_application", {
    actor_id: profile.id, application_id: id,
  });
  if (result.error) showError(path, result.error.code === "P0001" ? result.error.message : "Unable to verify this application.");
  revalidatePath(recruitmentAdminPath);
  redirect(`${path}#hr-review`);
}

export async function approveRecruitmentApplicationAction(id: string, status: RecruitmentEmployeeStatus, form: FormData) {
  const { profile } = await requireAllPermissions([ADMIN_RECRUITMENT_PERMISSION, "hr.manage_employees"]);
  const db = createSupabaseAdminClient();
  const path = adminRecruitmentApplicationHref(id);
  if (status !== "active" && status !== "probation") showError(path, "Choose a valid employee status.");

  const assignActive = status === "active";
  const result = await db.from("hr_recruitment_job_applications").select("id,profile_id,status,employee_record_id").eq("id", id).maybeSingle();
  if (result.error || !result.data || result.data.status === "DRAFT") notFound();
  if (result.data.status === "APPROVED") {
    if (assignActive) await openActiveEmployeeList(result.data.employee_record_id, path);
    redirect(`${path}#hr-review`);
  }
  if (result.data.status !== "VERIFIED") showError(path, "Verify the application before approving it.", assignActive);
  if (form.get("sealed") !== "yes") showError(path, "Confirm that HR signed, sealed and authorized the application.", assignActive);

  const endDate = String(form.get("probation_end") ?? "");
  const employmentType = String(form.get("employment_type") ?? "full_time");
  if ((endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate))
    || !["full_time", "part_time", "contract", "intern"].includes(employmentType)) {
    showError(path, "Enter a valid employment type and, where required, a probation end date.", assignActive);
  }

  let employeeId: string;
  try {
    employeeId = await withSignedRecruitmentPdf(form.get("hr_signed_application"), result.data, hrSignatureType, async (metadata) => {
      const approved = await db.rpc("approve_hr_recruitment_job_application", {
        actor_id: profile.id,
        application_id: id,
        requested_probation_end: endDate || null,
        requested_employment_type: employmentType,
        ...metadata,
        requested_employee_status: status,
      });
      if (approved.error || !approved.data) {
        throw new Error(approved.error?.code === "P0001" ? approved.error.message : "Unable to approve the application.");
      }
      return approved.data;
    });
  } catch (error) {
    showError(path, error instanceof Error ? error.message : "Unable to approve the application.", assignActive);
  }

  revalidatePath(recruitmentAdminPath);
  revalidatePath(routes.adminHrEmployees);
  if (assignActive) await openActiveEmployeeList(employeeId, path);
  redirect(`${path}#hr-review`);
}
