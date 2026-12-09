import { notFound } from "next/navigation";
import { HrPage, hrCard, hrField, hrPrimary, hrSecondary } from "@/components/hr/HrPage";
import { isAdmin } from "@/lib/auth/permissions";
import { requireAdminRecruitmentAccess } from "@/lib/hr/admin-recruitment";
import { getRecruitmentTemplate, listRecruitmentTemplateVersions } from "@/lib/hr/recruitment-template-data";
import {
  isRecruitmentTemplateKind, recruitmentTemplateKinds, recruitmentTemplateNames,
  recruitmentTemplatePath, recruitmentTemplatePdfHref, templateEditorHref,
} from "@/lib/hr/recruitment-template-design";
import { saveRecruitmentTemplate } from "./actions";

type Params = Promise<{ kind?: string; version?: string; success?: string; error?: string }>;

export default async function RecruitmentTemplatesPage({ searchParams }: { searchParams: Params }) {
  const { profile } = await requireAdminRecruitmentAccess();
  const params = await searchParams;
  const kind = params.kind ?? "application";
  if (!isRecruitmentTemplateKind(kind)) notFound();
  const versions = await listRecruitmentTemplateVersions(kind);
  const active = versions[0];
  if (!active) notFound();
  const version = params.version ? Number(params.version) : active.version;
  if (!Number.isSafeInteger(version) || version < 1) notFound();
  const template = await getRecruitmentTemplate(kind, { version });
  if (!template) notFound();

  const { design } = template;
  const isApplication = kind === "application";
  const preview = recruitmentTemplatePdfHref(kind, version);
  return (
    <HrPage title="Recruitment Document Templates" subtitle="Manage the formats used for applications and employee cards."
      success={params.success} error={params.error}>
      <nav aria-label="Document types" className="mb-4 flex flex-wrap gap-2">
        {recruitmentTemplateKinds.map((value) => (
          <a key={value} href={templateEditorHref(value)} aria-current={kind === value ? "page" : undefined}
            className={kind === value ? hrPrimary : hrSecondary}>{recruitmentTemplateNames[value]}</a>
        ))}
      </nav>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,24rem)]">
        <div className="space-y-4">
          <section className={hrCard}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{template.name}</h2>
                <p className="mt-1 text-sm text-[var(--muted-text)]">Version {version} · {version === active.version ? "Active" : "Previous"} · {isApplication ? "A4" : kind === "id-card" ? "85.6 × 54 mm" : "90 × 54 mm"}</p>
              </div>
              <a href={recruitmentTemplatePdfHref(kind, version, true)} className={hrSecondary}>Download Sample PDF</a>
            </div>
            <p className="mt-3 text-sm text-[var(--muted-text)]">The preview uses fictional details. Printed applications keep their assigned version. Employee cards use the active design.</p>
            <iframe title={`Sample ${recruitmentTemplateNames[kind]}`} src={preview} loading="lazy"
              className={`mt-4 w-full rounded-xl border bg-white ${isApplication ? "h-[35rem]" : "h-[23rem]"}`} />
            <a href={preview} target="_blank" rel="noreferrer" className="mt-3 inline-block font-semibold underline">Open Sample PDF</a>
          </section>
          <section className={hrCard}>
            <h2 className="font-semibold">Saved versions</h2>
            <ul className="mt-2 divide-y">
              {versions.map((item) => (
                <li key={item.version} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <a href={templateEditorHref(kind, item.version)} className="font-medium underline">
                    v{item.version} · {item.name}
                  </a>
                  <span className="text-[var(--muted-text)]">{item.version === active.version ? "Active" : "Previous"}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        {isAdmin(profile) ? (
          <form key={template.id} action={saveRecruitmentTemplate} className={`${hrCard} self-start space-y-4`}>
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="current_version" value={active.version} />
            <input type="hidden" name="source_version" value={version} />
            <h2 className="text-lg font-semibold">Edit format</h2>
            <label className="block text-sm font-semibold">Template name
              <input className={hrField} name="name" defaultValue={template.name} maxLength={80} required />
            </label>
            <label className="block text-sm font-semibold">Document title
              <input className={hrField} name="title" defaultValue={design.title} maxLength={52} required />
            </label>
            <label className="block text-sm font-semibold">Company name
              <input className={hrField} name="company" defaultValue={design.company} maxLength={60} required />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-semibold">Accent color
                <input className="mt-1 block h-11 w-full rounded-lg border p-1" name="accent" type="color" defaultValue={design.accent} />
              </label>
              <label className="text-sm font-semibold">Text color
                <input className="mt-1 block h-11 w-full rounded-lg border p-1" name="ink" type="color" defaultValue={design.ink} />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="show_brand" value="yes" defaultChecked={design.showBrand} />
              {isApplication ? "Show SEN logo" : "Show SEN logo and header"}
            </label>
            <label className="block text-sm font-semibold">{isApplication ? "Letterhead artwork" : "Blank card artwork"}
              <input className={hrField} name="artwork" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" />
              <span className="mt-1 block font-normal text-[var(--muted-text)]">PNG or JPEG, up to 2 MB.{!isApplication && " Use artwork at the card’s print dimensions."}</span>
            </label>
            {template.artwork_png && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="remove_artwork" value="yes" /> Remove saved artwork
            </label>}
            {isApplication ? (
              <label className="block text-sm font-semibold">Applicant details layout
                <select className={hrField} name="columns" defaultValue={design.columns}><option value="2">Two columns</option><option value="1">One column</option></select>
              </label>
            ) : (
              <fieldset className="space-y-3 border-t pt-3">
                <legend className="px-1 text-sm font-semibold">Card fields</legend>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm font-semibold">Text from left (%)
                    <input className={hrField} name="text_left" type="number" min={3} max={55} defaultValue={design.textLeft} required />
                  </label>
                  <label className="text-sm font-semibold">Text from top (%)
                    <input className={hrField} name="text_top" type="number" min={7} max={48} defaultValue={design.textTop} required />
                  </label>
                  <label className="text-sm font-semibold">Text width (%)
                    <input className={hrField} name="text_width" type="number" min={18} max={94} defaultValue={design.textWidth} required />
                  </label>
                  <label className="text-sm font-semibold">Name size (pt)
                    <input className={hrField} name="name_size" type="number" min={9} max={15} defaultValue={design.nameSize} required />
                  </label>
                </div>
                <label className="block text-sm font-semibold">Text alignment
                  <select className={hrField} name="alignment" defaultValue={design.alignment}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select>
                </label>
                {kind === "id-card" ? (
                  <label className="block text-sm font-semibold">Employee photo
                    <select className={hrField} name="photo_side" defaultValue={design.photoSide}><option value="right">Right</option><option value="left">Left</option><option value="none">Hide</option></select>
                  </label>
                ) : (
                  <>
                    <label className="block text-sm font-semibold">Company contact
                      <input className={hrField} name="contact_line" defaultValue={design.contactLine} maxLength={72} />
                    </label>
                    <label className="block text-sm font-semibold">Office contact or address
                      <input className={hrField} name="address_line" defaultValue={design.addressLine} maxLength={72} />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="show_work_email" value="yes" defaultChecked={design.showWorkEmail} /> Show employee’s SEN work email
                    </label>
                  </>
                )}
              </fieldset>
            )}
            <button className={hrPrimary}>Save and Use This Format</button>
          </form>
        ) : null}
      </div>
      <a href={recruitmentTemplatePath.replace("/templates", "")} className="mt-4 inline-block underline">Back to Recruitment</a>
    </HrPage>
  );
}
