import { redirect } from "next/navigation";
import { getRecruitmentReviewErrors } from "@/lib/hr/recruitment-application-review";
import { getRecruitmentJobApplication } from "@/lib/hr/recruitment-job-application-data";
import { recruitmentPdfResponse, renderRecruitmentApplicationPdf } from "@/lib/hr/recruitment-pdf";
import { recruitmentApplicationPath } from "@/lib/hr/recruitment-signatures";
import { getRecruitmentTemplate } from "@/lib/hr/recruitment-template-data";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const review = `${recruitmentApplicationPath}/review`;

export async function GET() {
  const state = await getRecruitmentJobApplication();
  const application = state.application;
  if (!application) redirect(recruitmentApplicationPath);
  if (!application.applicant_signed_at) {
    const errors = getRecruitmentReviewErrors(state);
    if (Object.keys(errors).length) redirect(`${review}?validation=${encodeURIComponent(JSON.stringify(errors))}#validation`);
  }

  let document;
  let templateId: string;
  try {
    const template = await getRecruitmentTemplate("application", application.pdf_template_id ? { id: application.pdf_template_id } : undefined);
    if (!template) throw new Error("No application template exists.");
    templateId = template.id;
    document = await renderRecruitmentApplicationPdf(state, template);
  } catch (error) {
    console.error("Recruitment PDF could not be rendered", error instanceof Error ? error.name : "UnknownError");
    redirect(`${review}?error=${encodeURIComponent("Unable to generate the application PDF right now. Please try again.")}#agreement`);
  }

  if (!application.applicant_signed_at) {
    let update = createSupabaseAdminClient().from("hr_recruitment_job_applications")
      .update({ prepared_revision: application.signing_revision, pdf_template_id: templateId })
      .eq("id", application.id).eq("profile_id", state.profile.id)
      .eq("status", application.status).eq("signing_revision", application.signing_revision)
      .is("applicant_signed_at", null);
    update = application.pdf_template_id ? update.eq("pdf_template_id", application.pdf_template_id) : update.is("pdf_template_id", null);
    const prepared = await update.select("id").maybeSingle();
    if (prepared.error || !prepared.data) {
      redirect(`${review}?error=${encodeURIComponent("The application changed. Review the latest version and download it again.")}#agreement`);
    }
  }
  return recruitmentPdfResponse(document.pdf, document.filename);
}
