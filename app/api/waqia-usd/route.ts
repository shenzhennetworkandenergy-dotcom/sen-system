import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publication } from "@/lib/waqia-usd/state.mjs";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const db = createSupabaseAdminClient();
    // Poll only published fields. The general category helper also signs unrelated SEN images.
    const [{ data, error }, categories] = await Promise.all([
      db.from("waqia_usd_slides").select("category_id,published:state->published"),
      db.from("business_categories").select("id,slug,name,tagline")
        .eq("is_active", true).is("archived_at", null).order("sort_order").order("name"),
    ]);
    if (error) throw error;
    if (categories.error) throw categories.error;
    const states = new Map(data.map(row => [row.category_id, { published: row.published }]));
    const body = JSON.stringify({ list: publication(categories.data, states) });
    const etag = 'W/"' + createHash("sha256").update(body).digest("hex") + '"';
    const headers = { "Cache-Control": "no-store", "ETag": etag, "Content-Type": "application/json" };
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(body, { headers });
  } catch {
    return new Response(null, { status: 503 });
  }
}
