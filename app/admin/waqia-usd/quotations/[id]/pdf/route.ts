import { usdContext } from "@/lib/waqia-usd/office-access";
import { getDraft } from "@/lib/waqia-usd/office";
import { renderQuotation } from "@/lib/waqia-usd/quotation-pdf";
import { uuid } from "@/lib/customers/shenzhen-scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
};
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await usdContext();
  const { id } = await params;
  const draft = uuid.test(id) ? getDraft(ctx, id) : null;
  if (!draft) return new Response(null, { status: 404, headers });
  const mode = new URL(req.url).searchParams.get("download") === "1" ? "attachment" : "inline";
  try {
    const pdf = await renderQuotation(draft, ctx.local);
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": mode + '; filename="' + draft.number + '-Draft.pdf"',
      },
    });
  } catch {
    return new Response("PDF temporarily unavailable. Your quotation is still saved.", {
      status: 503,
      headers,
    });
  }
}
