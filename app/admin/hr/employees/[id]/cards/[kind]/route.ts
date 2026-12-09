import { requirePermission } from "@/lib/auth/permissions";
import { getEmployeeCard } from "@/lib/hr/recruitment-card-data";
import { renderRecruitmentCardPdf } from "@/lib/hr/recruitment-pdf";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  await requirePermission("hr.manage_employees");
  const { id, kind } = await params;
  if (kind !== "id-card" && kind !== "visiting-card") return new Response("Card not found.", { status: 404 });
  const disposition = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
  try {
    const record = await getEmployeeCard({ id });
    if (!record) return new Response("Card not available.", { status: 404 });
    return await renderRecruitmentCardPdf(record.applicationId, record.employee, kind, disposition);
  } catch {
    return new Response("Unable to generate the card. Please try again.", { status: 503 });
  }
}
