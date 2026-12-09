export const recruitmentTemplateKinds = ["application", "id-card", "visiting-card"] as const;
export type RecruitmentTemplateKind = typeof recruitmentTemplateKinds[number];
export type EmployeeCardKind = Exclude<RecruitmentTemplateKind, "application">;
export const recruitmentTemplateNames: Record<RecruitmentTemplateKind, string> = {
  application: "Job Application",
  "id-card": "Employee ID Card",
  "visiting-card": "Visiting Card",
};

export function isRecruitmentTemplateKind(kind: string): kind is RecruitmentTemplateKind {
  return recruitmentTemplateKinds.some((value) => value === kind);
}

export type TemplateDesign = {
  title: string;
  company: string;
  accent: string;
  ink: string;
  showBrand: boolean;
  columns: 1 | 2;
  textLeft: number;
  textTop: number;
  textWidth: number;
  nameSize: number;
  alignment: "left" | "center" | "right";
  photoSide: "left" | "right" | "none";
  contactLine: string;
  addressLine: string;
  showWorkEmail: boolean;
};

const plain = (value: unknown, fallback: string, limit: number) =>
  typeof value === "string" ? value.trim().slice(0, limit) || fallback : fallback;
const optional = (value: unknown, fallback: string, limit: number) =>
  typeof value === "string" ? value.trim().slice(0, limit) : fallback;
const color = (value: unknown, fallback: string) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
function limit(value: unknown, fallback: number, min: number, max: number) {
  const number = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, number));
}

export function normalizeRecruitmentTemplate(kind: RecruitmentTemplateKind, source: unknown): TemplateDesign {
  const value = source && typeof source === "object" ? source as Partial<TemplateDesign> : {};
  const photoSide = kind === "id-card" && (value.photoSide === "left" || value.photoSide === "none") ? value.photoSide
    : kind === "id-card" ? "right" : "none";
  const left = limit(value.textLeft, photoSide === "left" ? 30 : 5, photoSide === "left" ? 28 : 3, 55);
  const right = photoSide === "right" ? 74 : 97;
  return {
    title: plain(value.title, kind === "application" ? "Job Application Form" : recruitmentTemplateNames[kind], 52),
    company: plain(value.company, "Shenzhen Energy & Networks", 60),
    accent: color(value.accent, "#17375d"),
    ink: color(value.ink, "#14223b"),
    showBrand: value.showBrand !== false,
    columns: value.columns === 1 ? 1 : 2,
    textLeft: left,
    textTop: limit(value.textTop, value.showBrand === false ? 26 : 35, value.showBrand === false ? 7 : 34, 48),
    textWidth: limit(value.textWidth, right - left, 18, right - left),
    nameSize: limit(value.nameSize, 12, 9, 15),
    alignment: value.alignment === "center" || value.alignment === "right" ? value.alignment : "left",
    photoSide,
    contactLine: optional(value.contactLine, "sen.com.bd · info@sen.com.bd", 72),
    addressLine: optional(value.addressLine, "+880 1805-226599 · Dhaka, Bangladesh", 72),
    showWorkEmail: value.showWorkEmail === true,
  };
}

export const recruitmentTemplatePath = "/admin/hr/recruitment/templates";

export function templateEditorHref(kind: RecruitmentTemplateKind, version?: number) {
  return `${recruitmentTemplatePath}?kind=${kind}${version ? `&version=${version}` : ""}`;
}

export function recruitmentTemplatePdfHref(kind: RecruitmentTemplateKind, version: number, download = false) {
  return `${recruitmentTemplatePath}/sample/${kind}?version=${version}${download ? "&download=1" : ""}`;
}
