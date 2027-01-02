import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { productKey } from "@/lib/waqia-usd/catalog.mjs";
import { loadCatalogue, loadProductDetails } from "@/lib/waqia-usd/products";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    // Keep large descriptions out of the list and use the existing public host route.
    const slug = new URL(request.url).searchParams.get("product");
    if (slug !== null) {
      if (!productKey(slug)) return new Response(null, { status: 404, headers });
      const details = await loadProductDetails(createSupabaseAdminClient(), slug);
      return details ? Response.json(details, { headers }) : new Response(null, { status: 404, headers });
    }
    const catalog = await loadCatalogue(createSupabaseAdminClient());
    return Response.json(catalog, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
