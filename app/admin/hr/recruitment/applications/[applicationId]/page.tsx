import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { HrPage, hrCard, hrField, hrPrimary, hrSecondary } from "@/components/hr/HrPage";
import { adminRecruitmentApplicationHref, adminRecruitmentDocumentHref, getSubmittedRecruitmentApplication } from "@/lib/hr/admin-recruitment";

import { approveRecruitmentApplicationAction, verifyRecruitmentApplicationAction } from "../../actions";

export const dynamic = "force-dynamic";

const shown = (value: unknown) => value === true ? "Yes" : value === false ? "No" : typeof value === "string" && value.trim() ? value : value == null ? "Not Provided" : String(value);
const Row = ({ label, value }: { label: string; value: unknown }) => <div><dt className="text-xs font-bold uppercase tracking-wide text-[var(--muted-text)]">{label}</dt><dd className="mt-1 whitespace-pre-wrap font-medium">{shown(value)}</dd></div>;
const documentLabel: Record<string, string> = { photograph: "Photograph", cv: "CV / Resume", nid_copy: "NID Copy", passport_copy: "Passport Copy", education_certificate: "Educational Certificate", experience_certificate: "Experience Certificate", qualification_certificate: "Professional / Training Certificate", other: "Other Supporting Document" };

function DocumentActions({ document }: { document: { id: string } }) {
  return <span className="flex flex-wrap gap-3"><a className="font-bold text-blue-700" href={adminRecruitmentDocumentHref(document.id)} target="_blank" rel="noreferrer">View</a><a className="font-bold text-emerald-700" href={adminRecruitmentDocumentHref(document.id, true)}>Download</a></span>;
}

export default async function AdminRecruitmentApplicationPage({ params, searchParams }: { params: Promise<{ applicationId: string }>; searchParams: Promise<{ error?: string; onboarding?: string }> }) {
  await connection();
  const [{ applicationId }, { error, onboarding }] = await Promise.all([params, searchParams]);
  const state = await getSubmittedRecruitmentApplication(applicationId);
  if (!state) notFound();
  const a = state.application;
  const docs = state.documents;
  const documentFor = (type: string, related?: string) => docs.find((item) => item.document_type === type && (related === undefined || item.related_record_id === related));
  const photograph = documentFor("photograph");
  const nidCopy = documentFor("nid_copy");
  const passportCopy = documentFor("passport_copy");
  const applicantSigned = documentFor("applicant_signed");
  const hrSigned = documentFor("hr_signed");
  const canApprove = state.canApprove;
  const assignActive = onboarding === "active";
  const status = assignActive ? "active" : "probation";
  const dhakaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  return <HrPage title="Recruitment Application" subtitle="Review the application, verify signatures and onboard the approved applicant." error={error}>
    <div className="mb-4"><a className="font-bold text-blue-700" href="/admin/hr/recruitment">← Submitted Applications</a></div>
    <section className={`${hrCard} border-blue-200 bg-blue-50/40`}><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-bold text-blue-700">{a.application_number}</p><h1 className="text-2xl font-bold">{a.full_name}</h1><p>{a.position_applied_for}</p></div><div className="text-right"><span className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-800">{a.status}</span><p className="mt-2 text-sm">{a.submitted_at ? new Date(a.submitted_at).toLocaleString() : "—"}</p></div></div></section>
    <div className="mt-5 space-y-5">
      <section id="hr-review" className={hrCard}>
        <h2 className="text-xl font-bold">HR verification and approval</h2>
        {!applicantSigned ? (
          <p className="mt-3">Waiting for the applicant to upload the signed application.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-3">
              <a className={hrSecondary} href={adminRecruitmentDocumentHref(applicantSigned.id, true)}>Download Applicant-Signed PDF</a>
              {hrSigned && <a className={hrSecondary} href={adminRecruitmentDocumentHref(hrSigned.id, true)}>Download HR-Signed and Sealed PDF</a>}
            </div>
            {a.status === "SUBMITTED" && (
              <form action={verifyRecruitmentApplicationAction.bind(null, a.id)} className="mt-4 space-y-3 border-t pt-4">
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="verified" value="yes" required className="mt-1"/>
                  I verified the applicant&apos;s signature, application details and supporting documents.
                </label>
                <button className={hrPrimary}>Verify Application</button>
              </form>
            )}
            {a.status === "VERIFIED" && canApprove && (
              <div className="mt-4 space-y-4 border-t pt-4">
                <nav aria-label="Onboarding options" className="flex flex-wrap gap-2">
                  <Link href={adminRecruitmentApplicationHref(a.id, true)} aria-current={assignActive ? "page" : undefined}
                    className={assignActive ? hrPrimary : hrSecondary}>Add as New Trainee</Link>
                  <Link href={`${adminRecruitmentApplicationHref(a.id)}#hr-review`} aria-current={!assignActive ? "page" : undefined}
                    className={assignActive ? hrSecondary : hrPrimary}>Onboard on Probation</Link>
                </nav>
                <form key={status} action={approveRecruitmentApplicationAction.bind(null, a.id, status)} className="space-y-4">
                  <h3 className="font-semibold">{assignActive ? "Authorize Trainee as an Active Employee" : "Approve probation onboarding"}</h3>
                  <p>Print the applicant-signed PDF. Sign and seal the HR section, then upload all pages in a single PDF.</p>
                  {!state.employee && <div className="grid gap-3 sm:grid-cols-2">
                    <label className="font-semibold">Employment type
                      <select className={hrField} name="employment_type" defaultValue="full_time">
                        <option value="full_time">Full time</option><option value="part_time">Part time</option>
                        <option value="contract">Contract</option><option value="intern">Intern</option>
                      </select>
                    </label>
                    <label className="font-semibold">Probation end date {assignActive && <span className="font-normal">(optional)</span>}
                      <input className={hrField} type="date" name="probation_end" min={dhakaDate} required={!assignActive}/>
                    </label>
                  </div>}
                  {assignActive ? (
                    <p className="text-sm">Authorization adds the trainee to Active Employees using the submitted application.
                      {state.employee && ` Existing employee record ${state.employee.employee_number} will be used.`}
                    </p>
                  ) : (
                    <p className="text-sm">{state.employee ? `Approval will link employee record ${state.employee.employee_number}.`
                      : "Probation starts on the approval date in Dhaka. The employee ID and Attendance become available when approval is saved."}</p>
                  )}
                  <label className="block font-semibold">HR-signed and sealed PDF <span className="font-normal">(up to 10 MB)</span>
                    <input className={hrField} type="file" name="hr_signed_application" accept="application/pdf,.pdf" required/>
                  </label>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" name="sealed" value="yes" required className="mt-1"/>
                    {assignActive ? "I signed and sealed the application and authorize this trainee as an active employee."
                      : "I signed and sealed the complete application on behalf of HR."}
                  </label>
                  <button className={hrPrimary}>{assignActive ? "Approve and Add Trainee" : "Approve and Onboard"}</button>
                </form>
              </div>
            )}
            {a.status === "VERIFIED" && !canApprove && <p className="mt-3">An HR user with employee management access can approve onboarding.</p>}
            {a.status === "APPROVED" && state.employee && (
              <div className="mt-4 border-t pt-4">
                <p><strong>{state.employee.employee_number}</strong> · {state.employee.employment_status}</p>
                {state.employee.probation_end_date && <p>Probation ends {state.employee.probation_end_date}</p>}
                <div className="mt-3 flex flex-wrap gap-3">
                  <a className={hrSecondary} href={`/admin/hr/employees/${state.employee.id}`}>Open HR Employee Record</a>
                  <a className={hrSecondary} href={`/admin/hr/recruitment/applications/${a.id}/cards/id-card`}>Download Employee ID Card</a>
                  <a className={hrSecondary} href={`/admin/hr/recruitment/applications/${a.id}/cards/visiting-card`}>Download Visiting Card</a>
                </div>
              </div>
            )}
          </>
        )}
      </section>
      <section className={hrCard}><h2 className="mb-4 text-xl font-bold">Personal Information</h2><dl className="grid gap-4 md:grid-cols-3"><Row label="Full Name" value={a.full_name}/><Row label="Father's Name" value={a.father_name}/><Row label="Mother's Name" value={a.mother_name}/><Row label="Date of Birth" value={a.date_of_birth}/><Row label="Gender" value={a.gender}/><Row label="Marital Status" value={a.marital_status}/>{a.marital_status === "Married" ? <><Row label="Spouse Name" value={a.spouse_name}/><Row label="Spouse Contact Number" value={a.spouse_contact_number}/></> : null}<Row label="Nationality" value={a.nationality}/><Row label="Phone" value={a.phone}/><Row label="Email" value={a.email}/><Row label="Present Address" value={a.present_address}/><Row label="Permanent Address" value={a.permanent_address}/><Row label="Emergency Contact Name" value={a.emergency_contact_name}/><Row label="Emergency Contact Phone" value={a.emergency_contact_phone}/><Row label="Emergency Contact Relationship" value={a.emergency_contact_relationship}/></dl></section>
      <section className={hrCard}><h2 className="mb-4 text-xl font-bold">Identity</h2>{photograph ? <div className="mb-4"><img className="h-40 w-32 rounded-xl border object-cover" src={adminRecruitmentDocumentHref(photograph.id)} alt={`Recent photograph of ${a.full_name}`} /><div className="mt-2"><DocumentActions document={photograph}/></div></div> : <p className="mb-4">Recent Photograph: Not Provided</p>}<dl className="grid gap-4 md:grid-cols-3"><Row label="NID Number" value={a.nid_number}/><div><dt className="text-xs font-bold uppercase text-[var(--muted-text)]">NID Copy</dt>{nidCopy ? <DocumentActions document={nidCopy}/> : <dd>Not Provided</dd>}</div><Row label="Passport Number" value={a.passport_number}/>{a.passport_number ? <><Row label="Passport Expiry Date" value={a.passport_expiry_date}/><div><dt className="text-xs font-bold uppercase text-[var(--muted-text)]">Passport Copy</dt>{passportCopy ? <DocumentActions document={passportCopy}/> : <dd>Not Provided</dd>}</div></> : null}</dl></section>
      <section className={hrCard}><h2 className="mb-4 text-xl font-bold">Employment / Application</h2><dl className="grid gap-4 md:grid-cols-3"><Row label="Position Applied For" value={a.position_applied_for}/><Row label="Preferred / Available Joining Date" value={a.preferred_joining_date}/><Row label="Current Employment Status" value={a.employment_status}/>{a.employment_status === "Employed" ? <><Row label="Current Employer" value={a.current_employer}/><Row label="Current Designation" value={a.current_designation}/></> : null}<Row label="Expected Salary" value={a.expected_salary}/><Row label="Currency" value={a.expected_salary ? a.salary_currency : null}/><Row label="Introduction / Reason for Applying" value={a.introduction}/></dl></section>
      <section className={hrCard}><h2 className="text-xl font-bold">Education</h2>{state.education.map((row, index) => { const document = documentFor("education_certificate", row.id); return <article key={row.id} className="mt-4 border-t pt-4"><h3 className="font-bold">Education #{index + 1}</h3><dl className="mt-3 grid gap-4 md:grid-cols-3"><Row label="Degree / Certificate" value={row.degree}/><Row label="Institution" value={row.institution}/><Row label="Subject / Group / Major" value={row.subject}/><Row label="Result / Grade / CGPA" value={row.result}/><Row label="Completion Year" value={row.completion_year}/></dl><div className="mt-3">{document ? <DocumentActions document={document}/> : <span>Certificate: Not Provided</span>}</div></article>})}</section>
      <section className={hrCard}><h2 className="text-xl font-bold">Work Experience</h2>{!a.has_experience ? <p className="mt-3">Applicant declared no previous work experience.</p> : state.experience.map((row, index) => { const document = documentFor("experience_certificate", row.id); return <article key={row.id} className="mt-4 border-t pt-4"><h3 className="font-bold">Experience #{index + 1}</h3><dl className="mt-3 grid gap-4 md:grid-cols-3"><Row label="Company / Organization" value={row.company}/><Row label="Designation" value={row.designation}/><Row label="From" value={row.from_date}/><Row label="To" value={row.currently_working ? "Currently Working Here" : row.to_date}/><Row label="Responsibilities / Experience Summary" value={row.responsibilities}/></dl><div className="mt-3">{document ? <DocumentActions document={document}/> : <span>Experience Certificate: Not Provided</span>}</div></article>})}</section>
      <section className={hrCard}><h2 className="text-xl font-bold">Professional Qualification / Training</h2>{!a.has_qualification ? <p className="mt-3">No professional qualification/training declared.</p> : state.qualifications.map((row, index) => { const document = documentFor("qualification_certificate", row.id); return <article key={row.id} className="mt-4 border-t pt-4"><h3 className="font-bold">Qualification #{index + 1}</h3><dl className="mt-3 grid gap-4 md:grid-cols-3"><Row label="Qualification / Training Name" value={row.qualification_name}/><Row label="Institution / Issuer" value={row.institution}/><Row label="Subject / Area" value={row.subject}/><Row label="Completion Year" value={row.completion_year}/><Row label="Additional Details" value={row.details}/></dl><div className="mt-3">{document ? <DocumentActions document={document}/> : <span>Certificate: Not Provided</span>}</div></article>})}</section>
      <section className={hrCard}><h2 className="text-xl font-bold">Skills</h2>{state.skills.length ? <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="py-2">Skill</th><th>Proficiency</th><th>Details</th></tr></thead><tbody>{state.skills.map((row) => <tr key={row.id} className="border-t"><td className="py-2">{shown(row.skill_name)}</td><td>{shown(row.proficiency)}</td><td>{shown(row.details)}</td></tr>)}</tbody></table></div> : <p className="mt-3">No skills added.</p>}</section>
      <section className={hrCard}><h2 className="text-xl font-bold">Document Center</h2>{docs.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead><tr><th className="py-2">Document</th><th>Context</th><th>File</th><th>Access</th></tr></thead><tbody>{docs.map((document) => { const educationIndex = state.education.findIndex((row) => row.id === document.related_record_id); const experience = state.experience.find((row) => row.id === document.related_record_id); const qualification = state.qualifications.find((row) => row.id === document.related_record_id); const context = educationIndex >= 0 ? `Education #${educationIndex + 1}` : experience ? experience.company : qualification ? qualification.qualification_name : "Application"; return <tr key={document.id} className="border-t"><td className="py-3 font-semibold">{documentLabel[document.document_type] ?? document.title}</td><td>{context}</td><td>{document.original_name}</td><td><DocumentActions document={document}/></td></tr>})}</tbody></table></div> : <p className="mt-3">No documents uploaded.</p>}</section>
    </div>
  </HrPage>;
}
