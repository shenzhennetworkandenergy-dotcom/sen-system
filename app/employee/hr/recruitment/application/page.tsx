import Link from "next/link";
import { connection } from "next/server";
import { EmployeeHrShell } from "@/components/hr/EmployeeHrShell";
import { RecruitmentJobApplicationForm } from "@/components/hr/RecruitmentJobApplicationForm";
import { getRecruitmentJobApplication } from "@/lib/hr/recruitment-job-application-data";

export const dynamic="force-dynamic";
export default async function RecruitmentJobApplicationPage({searchParams}:{searchParams:Promise<{success?:string;error?:string;submitted?:string;validation?:string}>}) {
  await connection(); const [state,params]=await Promise.all([getRecruitmentJobApplication(),searchParams]);
  let validationErrors:Record<string,string>={};
  try { validationErrors=params.validation?JSON.parse(params.validation):{}; } catch { validationErrors={}; }
  const application = state.application;
  if (application && application.status !== "DRAFT") {
    const headline = application.status === "APPROVED" ? "Application Approved"
      : application.applicant_signed_at ? "Application Submitted Successfully" : "Signed Application Required";
    return <EmployeeHrShell title="Recruitment Job Application" subtitle="Track your application and onboarding.">
      <section className="rounded-2xl border p-6">
        <h2 className="text-2xl font-bold">{headline}</h2>
        <dl className="mt-4 grid gap-3 md:grid-cols-3">
          <div><dt>Application Number</dt><dd className="font-bold">{application.application_number}</dd></div>
          <div><dt>Status</dt><dd className="font-bold">{application.status}</dd></div>
          <div><dt>Submitted On</dt><dd className="font-bold">{new Date(application.submitted_at).toLocaleString()}</dd></div>
        </dl>
        {application.status === "APPROVED" && state.employee && (
          <div className="mt-5 border-t pt-4">
            <p className="font-semibold">Employee ID {state.employee.employee_number}</p>
            <div className="mt-2 flex flex-wrap gap-4">
              <Link className="font-semibold underline" href="/employee/hr/recruitment/application/cards/id-card" prefetch={false} download>Download Employee ID Card</Link>
              <Link className="font-semibold underline" href="/employee/hr/recruitment/application/cards/visiting-card" prefetch={false} download>Download Visiting Card</Link>
              <a className="font-semibold underline" href="/employee/hr/attendance">Open Attendance</a>
            </div>
          </div>
        )}
        <a href="/employee/hr/recruitment/application/review" className="mt-5 inline-block rounded-xl border px-4 py-2 font-bold">
          {application.applicant_signed_at ? "View Application" : "Download and Upload Signed PDF"}
        </a>
      </section>
    </EmployeeHrShell>;
  }
  return <EmployeeHrShell title="Recruitment Job Application" subtitle="Save an incomplete draft and return at any time. Required fields are enforced only at final submission."><RecruitmentJobApplicationForm application={state.application} education={state.education} experience={state.experience} qualifications={state.qualifications} skills={state.skills} documents={state.documents} success={params.success} error={params.error} validationErrors={validationErrors}/></EmployeeHrShell>;
}
