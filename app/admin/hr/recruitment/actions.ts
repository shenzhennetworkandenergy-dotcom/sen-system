"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireAllPermissions } from "@/lib/auth/permissions";
import { ADMIN_RECRUITMENT_PERMISSION, requireAdminRecruitmentAccess } from "@/lib/hr/admin-recruitment";
import { hrSignatureType, recruitmentAdminPath, withSignedRecruitmentPdf } from "@/lib/hr/recruitment-signatures";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const applicationPath = (id: string) => `${recruitmentAdminPath}/applications/${encodeURIComponent(id)}`;

function showError(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}#hr-review`);
}

export async function verifyRecruitmentApplicationAction(id: string, form: FormData) {
  const { profile } = await requireAdminRecruitmentAccess();
  const path = applicationPath(id);
  if (form.get("verified") !== "yes") showError(path, "Confirm that you reviewed the signed application.");
  const result = await createSupabaseAdminClient().rpc("verify_hr_recruitment_job_application", {
    actor_id: profile.id, application_id: id,
  });
  if (result.error) showError(path, result.error.code === "P0001" ? result.error.message : "Unable to verify this application.");
  revalidatePath(recruitmentAdminPath);
  redirect(`${path}#hr-review`);
}

export async function approveRecruitmentApplicationAction(id: string, form: FormData) {
  const { profile } = await requireAllPermissions([ADMIN_RECRUITMENT_PERMISSION, "hr.manage_employees"]);
  const db = createSupabaseAdminClient();
  const path = applicationPath(id);
  const result = await db.from("hr_recruitment_job_applications").select("id,profile_id,status").eq("id", id).maybeSingle();
  if (result.error || !result.data || result.data.status === "DRAFT") notFound();
  if (result.data.status === "APPROVED") redirect(`${path}#hr-review`);
  if (result.data.status !== "VERIFIED") showError(path, "Verify the application before approving it.");
  if (form.get("sealed") !== "yes") showError(path, "Confirm that HR signed and sealed the complete application.");

  const endDate = String(form.get("probation_end") ?? "");
  const employmentType = String(form.get("employment_type") ?? "full_time");
  if ((endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate))
    || !["full_time", "part_time", "contract", "intern"].includes(employmentType)) {
    showError(path, "Enter a valid probation end date and employment type.");
  }

  try {
    await withSignedRecruitmentPdf(form.get("hr_signed_application"), result.data, hrSignatureType, async (metadata) => {
      const approved = await db.rpc("approve_hr_recruitment_job_application", {
        actor_id: profile.id,
        application_id: id,
        requested_probation_end: endDate || null,
        requested_employment_type: employmentType,
        ...metadata,
      });
      if (approved.error || !approved.data) {
        throw new Error(approved.error?.code === "P0001" ? approved.error.message : "Unable to approve the application.");
      }
    });
  } catch (error) {
    showError(path, error instanceof Error ? error.message : "Unable to approve the application.");
  }
  revalidatePath(recruitmentAdminPath);
  revalidatePath("/admin/hr/employees");
  redirect(`${path}#hr-review`);
}
