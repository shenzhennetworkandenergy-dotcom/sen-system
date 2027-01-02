import { privateHeaders as headers } from "@/lib/waqia/access";
import { companyEditor, staff, normalizeSignature } from "@/lib/waqia-usd/company";
import { OfficeError, settings, updateCompany } from "@/lib/waqia-usd/office";
export async function POST(req: Request) {
  const ctx = await companyEditor();
  const h = req.headers;
  if (
    h.get("origin") !== ctx.origin ||
    (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin") ||
    h.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 403, headers });
  const size = Number(h.get("content-length"));
  if (!(size > 0 && size < 3000000)) return new Response(null, { status: 413, headers });
  try {
    const data = await req.json();
    const employees = await staff();
    if (data.op === "signature" && typeof data.manager === "string") {
      return Response.json({ image: settings(ctx, employees, data.manager).image }, { headers });
    }
    if (data.op !== "save") throw new OfficeError("invalid");
    updateCompany(ctx, data.info, employees, await normalizeSignature(data.image));
    return Response.json(settings(ctx, employees), { headers });
  } catch (e) {
    return Response.json(
      { error: e instanceof OfficeError ? e.message : "unavailable" },
      { status: 409, headers },
    );
  }
}
