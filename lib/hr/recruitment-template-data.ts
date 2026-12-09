import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeRecruitmentTemplate, type RecruitmentTemplateKind } from "./recruitment-template-design";

const table = "hr_recruitment_document_templates";
const details = "id,kind,version,name,design,artwork_png";
type TemplateSelector = { id: string } | { version: number };

export async function getRecruitmentTemplate(kind: RecruitmentTemplateKind, selector?: TemplateSelector) {
  const database = createSupabaseAdminClient();
  let query = database.from(table).select(details).eq("kind", kind);
  if (selector) query = query.match(selector);
  const result = await query.order("version", { ascending: false }).limit(1).maybeSingle();
  if (result.error) throw new Error("Unable to load the recruitment template.");
  if (!result.data) return null;
  return { ...result.data, design: normalizeRecruitmentTemplate(kind, result.data.design) };
}

export async function listRecruitmentTemplateVersions(kind: RecruitmentTemplateKind) {
  const result = await createSupabaseAdminClient().from(table).select("version,name,created_at").eq("kind", kind)
    .order("version", { ascending: false });
  if (result.error) throw new Error("Unable to load recruitment template versions.");
  return result.data ?? [];
}

export type RecruitmentTemplate = NonNullable<Awaited<ReturnType<typeof getRecruitmentTemplate>>>;
