import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const employeeCardStatuses = ["active", "probation", "on_leave"];
export type EmployeeCardDetails = {
  employee_number: string;
  job_title: string;
  employment_status: string;
  display_name: string;
  probation_end_date: string | null;
  avatar_path: string | null;
  work_email: string | null;
};

export async function getEmployeeCard(selector: { id: string } | { profile_id: string }) {
  const db = createSupabaseAdminClient();
  const employee = await db.from("hr_employee_records")
    .select("id,profile_id,employee_number,job_title,employment_status,probation_end_date")
    .match(selector).is("archived_at", null).in("employment_status", employeeCardStatuses).maybeSingle();
  if (employee.error) throw new Error("Unable to load employee card information.");
  if (!employee.data) return null;
  const { data } = employee;
  const [profile, personal, application] = await Promise.all([
    db.from("profiles").select("full_name,avatar_path,email")
      .eq("id", data.profile_id).eq("status", "active").is("archived_at", null).maybeSingle(),
    db.from("hr_employee_profiles").select("preferred_name").eq("employee_record_id", data.id).maybeSingle(),
    db.from("hr_recruitment_job_applications").select("id")
      .eq("profile_id", data.profile_id).eq("employee_record_id", data.id).eq("status", "APPROVED").maybeSingle(),
  ]);
  if (profile.error || personal.error || application.error) throw new Error("Unable to load employee card information.");
  if (!profile.data) return null;
  const details: EmployeeCardDetails = {
    employee_number: data.employee_number,
    job_title: data.job_title,
    employment_status: data.employment_status,
    probation_end_date: data.probation_end_date,
    display_name: personal.data?.preferred_name?.trim() || profile.data.full_name?.trim() || data.employee_number,
    avatar_path: profile.data.avatar_path,
    work_email: profile.data.email,
  };
  return { applicationId: application.data?.id ?? null, employee: details };
}

export async function getApprovedRecruitmentCard(applicationSelector: { id: string } | { profile_id: string }) {
  const db = createSupabaseAdminClient();
  const application = await db.from("hr_recruitment_job_applications")
    .select("employee_record_id").match(applicationSelector).eq("status", "APPROVED").maybeSingle();
  if (application.error) throw new Error("Unable to load the approved application.");
  if (!application.data?.employee_record_id) return null;
  return getEmployeeCard({ id: application.data.employee_record_id });
}
