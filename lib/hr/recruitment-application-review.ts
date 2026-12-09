import type { getRecruitmentJobApplication } from "./recruitment-job-application-data";
import { validateRecruitmentDraft, type RecruitmentDraft } from "./recruitment-job-application";

type ApplicationState = Awaited<ReturnType<typeof getRecruitmentJobApplication>>;

export function getRecruitmentReviewErrors(state: ApplicationState) {
  const { application: a, education, experience, qualifications, skills, documents } = state;
  if (!a) return { application: "Save your Job Application before continuing." };
  const draft: RecruitmentDraft = {
    fullName: a.full_name ?? "",
    fatherName: a.father_name ?? "",
    motherName: a.mother_name ?? "",
    dateOfBirth: a.date_of_birth ?? "",
    gender: a.gender ?? "",
    maritalStatus: a.marital_status ?? "",
    nationality: a.nationality ?? "",
    phone: a.phone ?? "",
    email: a.email ?? "",
    presentAddress: a.present_address ?? "",
    permanentAddress: a.permanent_address ?? "",
    emergencyContactName: a.emergency_contact_name ?? "",
    emergencyContactPhone: a.emergency_contact_phone ?? "",
    emergencyContactRelationship: a.emergency_contact_relationship ?? "",
    spouseName: a.spouse_name ?? "",
    spouseContactNumber: a.spouse_contact_number ?? "",
    nidNumber: a.nid_number ?? "",
    passportNumber: a.passport_number ?? "",
    passportExpiryDate: a.passport_expiry_date ?? "",
    positionAppliedFor: a.position_applied_for ?? "",
    joiningDate: a.preferred_joining_date ?? "",
    employmentStatus: a.employment_status ?? "",
    currentEmployer: a.current_employer ?? "",
    currentDesignation: a.current_designation ?? "",
    expectedSalary: String(a.expected_salary ?? ""),
    salaryCurrency: a.salary_currency ?? "BDT",
    introduction: a.introduction ?? "",
    hasExperience: a.has_experience,
    hasQualification: a.has_qualification,
    education: education.map((r) => ({
      id: r.id, degree: r.degree ?? "", institution: r.institution ?? "", subject: r.subject ?? "",
      result: r.result ?? "", completionYear: String(r.completion_year ?? ""),
    })),
    experience: experience.map((r) => ({
      id: r.id, company: r.company ?? "", designation: r.designation ?? "", fromDate: r.from_date ?? "",
      toDate: r.to_date ?? "", currentlyWorking: r.currently_working, responsibilities: r.responsibilities ?? "",
    })),
    qualifications: qualifications.map((r) => ({
      id: r.id, name: r.qualification_name ?? "", institution: r.institution ?? "", subject: r.subject ?? "",
      completionYear: String(r.completion_year ?? ""), details: r.details ?? "",
    })),
    skills: skills.map((r) => ({
      id: r.id, name: r.skill_name ?? "", proficiency: r.proficiency ?? "", details: r.details ?? "",
    })),
  };
  const documentTypes = new Set(documents.map((doc) =>
    doc.related_record_id ? `${doc.document_type}:${doc.related_record_id}` : doc.document_type,
  ));
  return validateRecruitmentDraft(draft, true, documentTypes);
}
