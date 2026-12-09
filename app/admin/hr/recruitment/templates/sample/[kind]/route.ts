import { requireAdminRecruitmentAccess } from "@/lib/hr/admin-recruitment";
import { renderRecruitmentTemplateSample } from "@/lib/hr/recruitment-pdf";
import { getRecruitmentTemplate } from "@/lib/hr/recruitment-template-data";
import { isRecruitmentTemplateKind } from "@/lib/hr/recruitment-template-design";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  await requireAdminRecruitmentAccess();
  const { kind } = await params;
  if (!isRecruitmentTemplateKind(kind)) return new Response("Template not found.", { status: 404 });
  const query = new URL(request.url).searchParams;
  const version = query.get("version");
  if (version && (!/^\d{1,9}$/.test(version) || Number(version) < 1)) return new Response("Template not found.", { status: 404 });
  try {
    const template = await getRecruitmentTemplate(kind, version ? { version: Number(version) } : undefined);
    if (!template) return new Response("Template not found.", { status: 404 });
    return await renderRecruitmentTemplateSample(template, kind, query.get("download") === "1");
  } catch {
    return new Response("Unable to generate the sample PDF. Please try again.", { status: 503 });
  }
}
