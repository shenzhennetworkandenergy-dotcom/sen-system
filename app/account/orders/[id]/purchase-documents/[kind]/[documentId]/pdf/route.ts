import { cookies } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/session";
import { isPrivatePortalCookie } from "@/lib/auth/portals";
import { renderLocalDocumentPdf } from "@/lib/pdf/document-page";
import { getPurchaseDocument, purchaseDocumentHref } from "@/lib/sales/customer-documents";

type DocumentParams = { id: string; kind: string; documentId: string };
export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<DocumentParams> }) {
  const { profile } = await getCurrentProfile();
  const { id, kind, documentId } = await params;
  if (!profile || profile.status !== "active" || profile.archived_at || !["customer", "admin"].includes(profile.role)) {
    return new Response(null, { status: 404 });
  }
  const number = await getPurchaseDocument(id, profile.id, kind, documentId);
  if (!number) return new Response(null, { status: 404 });
  const sessionCookies = (await cookies()).getAll().filter(({ name }) =>
    isPrivatePortalCookie(name) || /^sb-[\w-]+-auth-token(?:\.\d+)?$/.test(name));
  try {
    const { pdf } = await renderLocalDocumentPdf(purchaseDocumentHref(id, kind, documentId), { cookies: sessionCookies });
    return new Response(new Uint8Array(pdf), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${String(number).replace(/[^\w-]/g, "-")}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    console.error("Unable to render customer purchase PDF.", error instanceof Error ? error.message : error);
    return new Response("PDF temporarily unavailable. Open the document and use Print / Save PDF.", { status: 503 });
  }
}
