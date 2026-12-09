import { requireEmployeeRecruitmentAccess } from "@/lib/hr/recruitment-access";
import { getApprovedRecruitmentCard } from "@/lib/hr/recruitment-card-data";
import { renderRecruitmentCardPdf } from "@/lib/hr/recruitment-pdf";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ kind: string }> }) {
  const context = await requireEmployeeRecruitmentAccess();
  const { kind } = await params;
  if (kind !== "id-card" && kind !== "visiting-card") return new Response("Card not found.", { status: 404 });
  const record = await getApprovedRecruitmentCard({ profile_id: context.profile.id });
  if (!record) return new Response("Card not available.", { status: 404 });
  try {
    return await renderRecruitmentCardPdf(record.applicationId, record.employee, kind);
  } catch {
    return new Response("Unable to generate the card. Please try again.", { status: 503 });
  }
}
