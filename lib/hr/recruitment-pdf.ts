import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { launchPdfBrowser } from "@/lib/pdf/chromium";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { type getRecruitmentJobApplication } from "./recruitment-job-application-data";
import { RECRUITMENT_DOCUMENT_BUCKET } from "./recruitment-job-application";
import { recruitmentTerms, recruitmentTermsNotice, RECRUITMENT_TERMS_VERSION } from "./recruitment-terms";

import { getRecruitmentTemplate, type RecruitmentTemplate } from "./recruitment-template-data";
import { type EmployeeCardKind } from "./recruitment-template-design";
import { type EmployeeCardDetails } from "./recruitment-card-data";

type ApplicationState = Awaited<ReturnType<typeof getRecruitmentJobApplication>>;
type Value = [string, unknown];
const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (character) => entities[character]);
const display = (value: unknown) => escape(value === true ? "Yes" : value === false ? "No" : value || value === 0 ? value : "—");
const fields = (values: Value[]) => `<dl>${values.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd dir="auto">${display(value)}</dd></div>`).join("")}</dl>`;
const block = (title: string, content: string) => `<section><h2>${escape(title)}</h2>${content}</section>`;
const numbered = (title: string, index: number, values: Value[]) => `<h3>${title} ${index + 1}</h3>${fields(values)}`;
const paragraph = (text: string) => `<p class="text" dir="auto">${escape(text)}</p>`;
const formatAcceptance = (date?: string | null) => date
  ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(date)) + " (Dhaka)"
  : "Timestamp unavailable";

const documentStyles = `
  @page { size: A4; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #14223b; font: 10.5pt/1.45 Arial, SENBengali, SENArabic, sans-serif; }
  header { display:flex; gap: 12pt; align-items:center; padding-bottom: 9pt; border-bottom: 2pt solid #10335b; }
  header img { width: 40pt; height: 40pt; object-fit: contain; }
  h1 { font-size: 19pt; line-height: 1.2; margin: 2pt 0 0; }
  h2 { font-size: 13pt; margin: 13pt 0 5pt; padding: 3pt 6pt; background:#eaf1fa; break-after: avoid; }
  h3 { font-size: 11pt; margin: 7pt 0 3pt; break-after: avoid; }
  p { margin: 5pt 0; orphans: 3; widows: 3; }
  .meta, dt { color:#40536a; font-size: 9pt; }
  .text, dd { white-space: pre-wrap; overflow-wrap: anywhere; }
  dl { margin: 0 0 4pt; columns: 2; column-gap: 13pt; }
  dl div { break-inside: avoid; padding: 3pt 0 3pt; border-bottom: .5pt solid #c6d3e2; }
  dt { font-weight: bold; }
  dd { margin: 1pt 0 0; }
  .photo { float: right; width: 26mm; height: 33mm; object-fit: contain; margin: 7pt 0 4pt 12pt; }
  .terms-start { break-before: page; }
  .terms { white-space: normal; }
  .terms p { font-size: 11pt; line-height: 1.48; margin:0 0 4pt; }
  .terms-list { margin: 4pt 0 8pt; padding-inline-start: 18pt; }
  .terms-list li { margin-bottom: 3pt; }
  .signatures { break-inside: avoid; border: .75pt solid #8fa5bd; padding: 0 9pt 8pt; margin: 12pt 0 0; }
  .signatures p { margin-bottom: 23pt; }
  .hr-signatures p { margin-bottom: 29mm; }
  .signature-line { border-top: .75pt solid #93a8c1; display: inline-block; padding-top: 2pt; width: 46%; margin-inline-end: 3%; }
`;

const cardStyles = `
  * { box-sizing: border-box; }
  body { margin: 0; font: 9pt/1.2 Arial, SENBengali, SENArabic, sans-serif; color: var(--ink); }
  article { position: relative; height: 53.5mm; overflow: hidden; border: .25mm solid var(--accent); }
  .card-art { position: absolute; width: 100%; height: 100%; inset: 0; object-fit: cover; }
  header { margin: 3mm 4mm 0; display: flex; align-items: center; gap: 2mm; border-bottom: .2mm solid var(--accent); padding-bottom: 2mm; }
  header img { width: 8mm; height: 8mm; object-fit: contain; }
  .company { font-size: 8pt; font-weight: bold; }
  .type { font-size: 7pt; letter-spacing: .05em; }
  .details { position: absolute; left: var(--left); top: var(--top); width: var(--width); text-align: var(--align); }
  h1, p, .company, .type { overflow-wrap: anywhere; }
  h1 { font-size: var(--name-size); margin: 0 0 1.1mm; line-height: 1.12; }
  p { margin: .85mm 0; }
  .photo { position: absolute; top: 36%; width: 18%; height: 37%; border: .2mm solid var(--accent); object-fit: cover; }
  .photo-left { left: 5%; }
  .photo-right { right: 5%; }
  .dummy-photo { display: grid; place-items: center; background: #ecf2f8; font-size: 7pt; }
  .sample-label { position: absolute; right: 2mm; bottom: 1mm; font-size: 6pt; color: var(--ink); }
`;

function templateArtwork(template: RecruitmentTemplate) {
  const image = template.artwork_png;
  return typeof image === "string" && /^[A-Za-z0-9+/]+={0,2}$/.test(image) ? `data:image/png;base64,${image}` : "";
}

async function photoData(bucket: string, objectPath: string) {
  const download = await createSupabaseAdminClient().storage.from(bucket).download(objectPath);
  if (!download.data || download.error || !["image/jpeg", "image/png", "image/webp"].includes(download.data.type)) return "";
  const encoded = Buffer.from(await download.data.arrayBuffer()).toString("base64");
  return `data:${download.data.type};base64,${encoded}`;
}

async function pdfAssets() {
  const [bangla, arabic, logo] = await Promise.all([
    readFile(path.join(process.cwd(), "lib/hr/assets/NotoSansBengali.ttf")),
    readFile(path.join(process.cwd(), "lib/hr/assets/NotoSansArabic.ttf")),
    readFile(path.join(process.cwd(), "public/brand/sen-official-logo.png")),
  ]);
  const font = (name: string, buffer: Buffer) =>
    `@font-face { font-family:${name}; src:url(data:font/ttf;base64,${buffer.toString("base64")}) format('truetype'); font-weight:100 900; }`;
  return { fonts: font("SENBengali", bangla) + font("SENArabic", arabic), logo: `data:image/png;base64,${logo.toString("base64")}` };
}

async function applicantPhoto(applicationId: string) {
  const db = createSupabaseAdminClient();
  const result = await db.from("hr_recruitment_job_documents").select("storage_path,mime_type")
    .eq("application_id", applicationId).eq("document_type", "photograph").maybeSingle();
  if (result.error) throw new Error("Unable to load the applicant photo.");
  const photo = result.data;
  if (!photo || !["image/jpeg", "image/png"].includes(photo.mime_type)) return "";
  return photoData(RECRUITMENT_DOCUMENT_BUCKET, photo.storage_path);
}

async function renderPdf(title: string, content: string, styles: string, footer?: string) {
  const browser = await launchPdfBrowser(process.env.RECRUITMENT_PDF_BROWSER_PATH?.trim() || undefined);
  try {
    const page = await browser.newPage({ serviceWorkers: "block", colorScheme: "light" });
    page.setDefaultTimeout(15_000);
    await page.route("**/*", (route) => route.abort());
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(title)}</title><style>${styles}</style><body>${content}</body></html>`);
    await page.evaluate(async () => { await document.fonts.ready; });
    return await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      ...(footer ? {
        displayHeaderFooter: true,
        headerTemplate: "<span></span>",
        footerTemplate: `<div style="box-sizing:border-box;width:100%;padding:0 14mm;display:flex;justify-content:space-between;color:#40536a;font-size:8pt"><span>${escape(footer)}</span><span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
        margin: { top: "13mm", bottom: "15mm", left: "14mm", right: "14mm" },
      } : { margin: { top: 0, bottom: 0, left: 0, right: 0 } }),
    });
  } finally {
    await browser.close();
  }
}

export function recruitmentPdfResponse(pdf: Uint8Array, filename: string, disposition: "inline" | "attachment" = "attachment") {
  return new Response(new Uint8Array(pdf), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `${disposition}; filename="${filename}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "frame-ancestors 'self'",
    "X-Frame-Options": "SAMEORIGIN",
  } });
}

type ApplicationDocument = Pick<ApplicationState, "application" | "education" | "experience" | "qualifications" | "skills" | "documents">;

export async function renderRecruitmentApplicationPdf(state: ApplicationState, template: RecruitmentTemplate) {
  const a = state.application;
  if (!a) throw new Error("No job application exists.");
  const [photo, acceptance] = await Promise.all([
    applicantPhoto(a.id),
    createSupabaseAdminClient().from("hr_recruitment_term_acceptances").select("step_number,accepted_at")
      .eq("process_id", a.process_id).eq("profile_id", a.profile_id).order("step_number"),
  ]);
  if (acceptance.error) throw new Error("Unable to load the accepted terms.");
  const timestamps = new Map<number, string | null>((acceptance.data ?? []).map((row) => [row.step_number, row.accepted_at]));
  return renderApplicationDocument(state, template, photo, timestamps);
}

async function renderApplicationDocument(
  state: ApplicationDocument, template: RecruitmentTemplate, photo: string, timestamps: Map<number, string | null>, sample = false,
) {
  const a = state.application;
  if (!a) throw new Error("No job application exists.");
  const asset = await pdfAssets();
  const { design } = template;
  const artwork = templateArtwork(template);
  const reference = sample ? "DEMO ONLY" : `${String(a.id).toUpperCase()} / R${a.signing_revision}`;

  const relatedFile = (kind: string, id: string) =>
    state.documents.find((doc) => doc.document_type === kind && doc.related_record_id === id)?.original_name;
  const content = `
    ${artwork ? `<img class="letterhead" src="${artwork}" alt="">` : ""}
    <header>${design.showBrand ? `<img src="${asset.logo}" alt="SEN">` : ""}<div><strong>${escape(design.company)}</strong><h1>${escape(design.title)}</h1></div></header>
    <p class="meta">${sample ? "DEMO · SAMPLE ONLY" : `Signing reference ${escape(reference)}${a.application_number ? ` · ${escape(a.application_number)}` : ""}`} · Template v${template.version}</p>
    ${photo ? `<img class="photo" src="${photo}" alt="Applicant photograph">` : ""}
    ${block("Personal details", fields([
      ["Full name", a.full_name], ["Date of birth", a.date_of_birth], ["Father's name", a.father_name],
      ["Mother's name", a.mother_name], ["Gender", a.gender], ["Marital status", a.marital_status],
      ["Nationality", a.nationality], ["Phone", a.phone], ["Email", a.email], ["Spouse name", a.spouse_name],
      ["Spouse contact", a.spouse_contact_number], ["Present address", a.present_address],
      ["Permanent address", a.permanent_address], ["Emergency contact", a.emergency_contact_name],
      ["Emergency phone", a.emergency_contact_phone], ["Emergency contact relationship", a.emergency_contact_relationship],
    ]))}
    ${block("Identity", fields([["National ID", a.nid_number], ["Passport", a.passport_number], ["Passport expiry", a.passport_expiry_date]]))}
    ${block("Position and employment", fields([
      ["Position applied for", a.position_applied_for], ["Preferred joining date", a.preferred_joining_date],
      ["Current employment status", a.employment_status], ["Current employer", a.current_employer],
      ["Current designation", a.current_designation],
      ["Expected salary", a.expected_salary == null ? null : `${a.expected_salary} ${a.salary_currency}`],
    ]) + "<h3>Introduction and reason for applying</h3>" + paragraph(a.introduction ?? ""))}
    ${block("Education", state.education.map((row, index) => numbered("Education", index, [
      ["Degree", row.degree], ["Institution", row.institution], ["Subject", row.subject],
      ["Result", row.result], ["Completion year", row.completion_year], ["Certificate", relatedFile("education_certificate", row.id)],
    ])).join("") || "<p>No education records provided.</p>")}
    ${block("Work experience", fields([["Declared experience", a.has_experience]]) + state.experience.map((row, index) =>
      numbered("Experience", index, [["Company", row.company], ["Designation", row.designation],
        ["From", row.from_date], ["To", row.currently_working ? "Present" : row.to_date],
        ["Certificate", relatedFile("experience_certificate", row.id)]]) +
        "<h3>Responsibilities</h3>" + paragraph(row.responsibilities ?? "")).join(""))}
    ${block("Professional qualifications and training", fields([["Declared qualifications", a.has_qualification]]) +
      state.qualifications.map((row, index) => numbered("Qualification", index, [
        ["Qualification", row.qualification_name], ["Institution", row.institution], ["Subject", row.subject],
        ["Completion year", row.completion_year], ["Details", row.details],
        ["Certificate", relatedFile("qualification_certificate", row.id)],
      ])).join(""))}
    ${block("Skills", state.skills.map((row, index) => numbered("Skill", index, [
      ["Skill", row.skill_name], ["Proficiency", row.proficiency], ["Details", row.details],
    ])).join("") || "<p>No skills declared.</p>")}
    ${block("Supporting documents", fields(state.documents
      .filter((doc) => !["applicant_signed", "hr_signed"].includes(doc.document_type))
      .map((doc) => [doc.title, doc.original_name])))}
    <div class="terms-start"><h2>Accepted Terms &amp; Conditions</h2>
      <p class="meta">Version ${RECRUITMENT_TERMS_VERSION} · 9/9 steps completed</p>
      <div class="terms">${recruitmentTermsNotice.split(/\n+/).filter(Boolean).map(paragraph).join("")}</div>
      ${recruitmentTerms.map((step, index) => `<section><h3 lang="bn">${escape(step.title)}</h3>
        <p class="meta">Accepted ${formatAcceptance(timestamps.get(index + 1))}</p>
        <div class="terms">${step.body.split(/\n+/).filter(Boolean).map(paragraph).join("")}</div>
        <ul class="terms-list" lang="bn">${step.consents.map((consent) => `<li dir="auto">${escape(consent)}</li>`).join("")}</ul>
      </section>`).join("")}
    </div>
    <section class="signatures"><h2>Applicant declaration</h2>
      <p>I apply for the position stated above. I confirm that the information and supporting documents are true and complete to the best of my knowledge and that I accept the Terms &amp; Conditions recorded in this application.</p>
      <div class="signature-line">Applicant signature</div><div class="signature-line">Date</div>
    </section>
    <section class="signatures hr-signatures"><h2>HR verification and approval</h2>
      <p>For HR use. Verify the signed application and supporting documents. Sign and apply the official seal before uploading the complete approved copy.</p>
      <div class="signature-line">HR signature and date</div><div class="signature-line">Official seal</div>
    </section>
  `;
  const style = `body { color:${design.ink}; } header { border-color:${design.accent}; }
    h2 { border-inline-start: 2pt solid ${design.accent}; } dl { columns: ${design.columns}; }
    .letterhead { width: 100%; max-height: 32mm; object-fit: contain; object-position: center; }`;
  const pdf = await renderPdf(design.title, content, asset.fonts + documentStyles + style, `SEN · ${reference} · Template v${template.version}`);
  return { pdf, filename: `SEN-Job-Application-${String(a.id).slice(0, 8)}-R${a.signing_revision}.pdf` };
}

export async function renderRecruitmentCardPdf(
  applicationId: string | null,
  employee: EmployeeCardDetails,
  kind: EmployeeCardKind,
  disposition: "inline" | "attachment" = "attachment",
  selectedTemplate?: RecruitmentTemplate,
  sample = false,
) {
  const [asset, template] = await Promise.all([pdfAssets(), selectedTemplate ?? getRecruitmentTemplate(kind)]);
  if (!template) throw new Error("No card template exists.");
  const { design } = template;
  const isId = kind === "id-card";
  const showPhoto = isId && design.photoSide !== "none";
  const photo = showPhoto && !sample
    ? (employee.avatar_path && await photoData("profile-avatars", employee.avatar_path)) || (applicationId ? await applicantPhoto(applicationId) : "")
    : "";
  const picture = photo
    ? `<img class="photo photo-${design.photoSide}" src="${photo}" alt="Employee photograph">`
    : sample && showPhoto ? `<span class="photo photo-${design.photoSide} dummy-photo">Photo</span>` : "";
  const artwork = templateArtwork(template);
  const text = (value: string, className?: string) => value ? `<p dir="auto"${className ? ` class="${className}"` : ""}>${escape(value)}</p>` : "";
  const idLine = `${employee.employee_number}${employee.employment_status === "probation" ? " · Probation" : ""}`;
  const workEmail = sample ? "work-email@example.test"
    : employee.work_email && /@sen\.com\.bd$/i.test(employee.work_email) ? employee.work_email : "";
  const fitNameSize = employee.display_name.length > 32 ? Math.min(design.nameSize, 10) : design.nameSize;
  const content = `<article>
    ${artwork ? `<img class="card-art" src="${artwork}" alt="">` : ""}
    ${design.showBrand ? `<header style="position:relative"><img src="${asset.logo}" alt="SEN"><div>
      <div class="company">${escape(design.company)}</div><div class="type">${escape(design.title.toUpperCase())}</div></div></header>` : ""}
    ${picture}
    <div class="details"><h1 dir="auto">${escape(employee.display_name)}</h1>${text(employee.job_title)}
      ${isId ? `<p><strong>${escape(idLine)}</strong></p>
        ${employee.employment_status === "probation" && employee.probation_end_date ? text(`Probation ends ${employee.probation_end_date}`) : ""}`
        : `${text(design.contactLine)}${text(design.addressLine)}${design.showWorkEmail ? text(workEmail) : ""}`}
    </div>${sample ? '<span class="sample-label">DEMO · SAMPLE ONLY</span>' : ""}
    </article>`;
  const size = isId ? "85.6mm 54mm" : "90mm 54mm";
  const variables = `:root { --accent:${design.accent}; --ink:${design.ink}; --left:${design.textLeft}%;
    --top:${design.textTop}%; --width:${design.textWidth}%; --align:${design.alignment}; --name-size:${fitNameSize}pt; }`;
  const pdf = await renderPdf(design.title, content, `${asset.fonts}${cardStyles}@page { size:${size}; margin:0; }${variables}`);
  const cardNumber = employee.employee_number.replace(/[^a-zA-Z0-9-]/g, "");
  return recruitmentPdfResponse(pdf, `SEN-${kind}-${cardNumber}.pdf`, disposition);
}

export async function renderRecruitmentTemplateSample(template: RecruitmentTemplate, kind: "application" | EmployeeCardKind, download: boolean) {
  const disposition = download ? "attachment" : "inline";
  if (kind !== "application") {
    return renderRecruitmentCardPdf(null, {
      employee_number: "DEMO-0001", display_name: "সামিয়া আক্তার", job_title: "Service Engineer",
      employment_status: "probation", probation_end_date: "2027-03-31", avatar_path: null, work_email: "samia@example.sen.test",
    }, kind, disposition, template, true);
  }
  const state: ApplicationDocument = {
    application: {
      full_name: "সামিয়া আক্তার", date_of_birth: "2000-01-01", father_name: "Sample Father", mother_name: "Sample Mother",
      gender: "Female", marital_status: "Single", nationality: "Bangladeshi", phone: "01700000000",
      email: "applicant@example.test", present_address: "ডেমো ঠিকানা, ঢাকা", permanent_address: "ডেমো ঠিকানা, ঢাকা",
      emergency_contact_name: "Sample Contact", emergency_contact_phone: "01700000001", emergency_contact_relationship: "Sibling",
      nid_number: "0000000000", position_applied_for: "Service Engineer", preferred_joining_date: "2027-01-01",
      employment_status: "Unemployed", expected_salary: 25000, salary_currency: "BDT",
      introduction: "This is a fictional application used to check layout, pagination and signature placement.",
      has_experience: false, has_qualification: false,
    },
    education: [{ id: "demo-education", degree: "Diploma", institution: "Sample Institute", subject: "Engineering", result: "3.50", completion_year: 2024 }],
    experience: [], qualifications: [], skills: [{ skill_name: "Technical support", proficiency: "Intermediate" }],
    documents: [{ id: "demo-cv", document_type: "cv", related_record_id: null, title: "CV",
      original_name: "sample-cv.pdf", mime_type: "application/pdf", size_bytes: 1000, created_at: "2026-12-09T06:00:00Z" }],
  };
  const dates = new Map(Array.from({ length: 9 }, (_, i) => [i + 1, "2026-12-09T06:00:00Z"]));
  const { pdf } = await renderApplicationDocument(state, template, "", dates, true);
  return recruitmentPdfResponse(pdf, "SEN-sample-job-application.pdf", disposition);
}
