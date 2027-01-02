import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publication } from "@/lib/waqia-usd/state.mjs";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const [{ data, error }, categories] = await Promise.all([
      createSupabaseAdminClient().from("waqia_usd_slides").select("category_id,published:state->published"),
      getBusinessCategories(),
    ]);
    if (error) throw error;
    const states = new Map(data.map(row => [row.category_id, { published: row.published }]));
    return Response.json({ list: publication(categories, states) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
