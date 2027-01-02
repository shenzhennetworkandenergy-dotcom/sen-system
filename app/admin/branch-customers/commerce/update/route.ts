import { office, products, sourceQuote } from "@/lib/shenzhen/server";
import { usdOfficeEnabled } from "@/lib/waqia-usd/office-access";
import { currentSeller } from "@/lib/waqia-usd/office";
import { staff } from "@/lib/waqia-usd/company";
import { execute, CommerceError } from "@/lib/shenzhen/commerce";
import type { Command } from "@/lib/shenzhen/model";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
export async function POST(request: Request) {
  const ctx = await office();
  const h = request.headers;
  if (
    h.get("origin") !== ctx.origin ||
    (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin") ||
    h.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 403, headers });
  const size = Number(h.get("content-length"));
  if (!(size > 0 && size <= 40000)) return new Response(null, { status: 413, headers });
  const input: Command = await request.json().catch(() => null);
  if (!input || typeof input.op !== "string")
    return Response.json({ error: "invalid" }, { status: 400, headers });
  try {
    const master = ["save", "issue", "confirm", "convert"].includes(input.op) ? await products() : [];
    const copy = input.op === "save" && input.original ? await sourceQuote(ctx, input.original) : undefined;
    const profile =
      input.op === "save" && input.kind === "quote" && usdOfficeEnabled()
        ? currentSeller({ session: ctx.session, directory: ctx.inventory }, await staff())
        : undefined;
    const id = execute(ctx, input, master, copy, profile);
    return Response.json({ id }, { headers });
  } catch (e) {
    const known = e instanceof CommerceError;
    return Response.json(
      { error: known ? e.message : "unavailable" },
      { status: known ? 409 : 503, headers },
    );
  }
}
