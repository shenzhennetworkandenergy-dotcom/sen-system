import { cookies } from "next/headers";
import { isPrivatePortalCookie } from "@/lib/auth/portals";
import { getCurrentProfile } from "@/lib/auth/session";
import { getAssignedEpsChallan } from "@/lib/orders/eps-paid-fulfilment";
import { renderLocalDocumentPdf } from "@/lib/pdf/document-page";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const { profile } = await getCurrentProfile();
  if (profile?.role !== "employee" || profile.status !== "active" || profile.archived_at) {
    return new Response(null, { status: 404 });
  }
  const { assignmentId } = await params;
  const challan = await getAssignedEpsChallan(assignmentId, profile.id);
  if (!challan) return new Response(null, { status: 404 });
  const sessionCookies = (await cookies()).getAll().filter(({ name }) =>
    isPrivatePortalCookie(name) || /^sb-[\w-]+-auth-token(?:\.\d+)?$/.test(name));
  try {
    const { pdf } = await renderLocalDocumentPdf(`/employee/work/${assignmentId}/delivery-challan`, { cookies: sessionCookies });
    return new Response(new Uint8Array(pdf), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${challan.number.replace(/[^\w-]/g, "-")}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return new Response("PDF temporarily unavailable. Open the challan and use Print / Save PDF.", { status: 503 });
  }
}
