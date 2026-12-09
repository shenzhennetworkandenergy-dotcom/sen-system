import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function getApprovedRecruitmentCard(applicationSelector: { id: string } | { profile_id: string }) {
  const db = createSupabaseAdminClient();
  const application = await db.from("hr_recruitment_job_applications")
    .select("id,employee_record_id,profile_id,full_name").match(applicationSelector).eq("status", "APPROVED").maybeSingle();
  if (!application.data?.employee_record_id || application.error) return null;
  const employee = await db.from("hr_employee_records")
    .select("employee_number,job_title,employment_status,probation_end_date")
    .eq("id", application.data.employee_record_id).eq("profile_id", application.data.profile_id)
    .is("archived_at", null).in("employment_status", ["active", "probation", "on_leave"]).maybeSingle();
  if (employee.error || !employee.data) return null;
  return {
    applicationId: application.data.id,
    employee: { ...employee.data, display_name: application.data.full_name },
  };
}
