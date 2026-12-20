import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { initial } from "@/lib/waqia/content.mjs";
import { website } from "@/lib/waqia/banners.mjs";

export const dynamic = "force-dynamic";
export async function GET() {
  const [{ data, error }, categories] = await Promise.all([
    createSupabaseAdminClient().rpc("published_waqia_website"),
    getBusinessCategories().catch(() => {
      console.error("SEN business categories unavailable for Waqia.");
      return [];
    }),
  ]);
  if (error) return new Response(null, { status: 503 });
  return Response.json(website(data ?? initial, categories), { headers: { "Cache-Control": "no-store" } });
}
