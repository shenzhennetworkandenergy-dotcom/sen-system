import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadCatalogue } from "@/lib/waqia-usd/products";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const catalog = await loadCatalogue(createSupabaseAdminClient());
    return Response.json(catalog, { headers: { "Cache-Control": "public, max-age=30, must-revalidate" } });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
