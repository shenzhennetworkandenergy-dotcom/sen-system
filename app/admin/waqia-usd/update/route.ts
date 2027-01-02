import { selectedCustomer } from "@/lib/customers/shenzhen-server";
import { usdContext, pricedProducts } from "@/lib/waqia-usd/office-access";
import { saveCustomer, saveQuote, OfficeError } from "@/lib/waqia-usd/office";
import { staff, quoteItems } from "@/lib/waqia-usd/company";
import type { Command } from "@/lib/waqia-usd/office-model";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
export async function POST(req: Request) {
  const ctx = await usdContext();
  const h = req.headers;
  if (
    h.get("origin") !== ctx.origin ||
    (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin") ||
    h.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 403, headers });
  const size = Number(h.get("content-length"));
  if (!(size > 0 && size <= 40000)) return new Response(null, { status: 413, headers });
  const input: Command = await req.json().catch(() => null);
  if (!input || !["customer", "quote"].includes(input.op))
    return Response.json({ error: "invalid" }, { status: 400, headers });
  try {
    const id =
      input.op === "customer"
        ? saveCustomer(ctx, input, input.source ? (await selectedCustomer(input.source))?.id : undefined)
        : saveQuote(
            ctx,
            input,
            await quoteItems(await pricedProducts(ctx.directory), input.items),
            await staff(),
          );
    return Response.json({ id }, { headers });
  } catch (err) {
    return Response.json(
      { error: err instanceof OfficeError ? err.message : "unavailable" },
      { status: err instanceof OfficeError ? 409 : 503, headers },
    );
  }
}
