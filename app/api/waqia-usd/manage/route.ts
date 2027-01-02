import { getCurrentProfile } from "@/lib/auth/session";
import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { waqiaEditor, privateHeaders, localWaqiaEditor } from "@/lib/waqia/access";
import { readSlideRequest, prepareImage, editable, fresh, change, SlideError } from "@/lib/waqia-usd/state.mjs";

export const dynamic = "force-dynamic";
function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateHeaders });
}
async function handle(request: Request) {
  const { supabase, profile } = await getCurrentProfile();
  if (!profile || !await waqiaEditor(profile, supabase)) return json({ error: "Website access required." }, 403);
  try {
    const input = request.method === "POST" ? await readSlideRequest(request) : null;
    if (Buffer.isBuffer(input)) return json({ image: await prepareImage(input) });
    const categories = await getBusinessCategories();
    const db = createSupabaseAdminClient();
    const query = db.from("waqia_usd_slides").select("category_id,state");
    if (!input) {
      const { data, error } = await query;
      if (error) throw error;
      const states = new Map(data.map(row => [row.category_id, row.state]));
      return json({ list: categories.map(c => editable(c, states.get(c.id))) });
    }
    const category = categories.find(c => c.id === input.id);
    if (!category) throw new SlideError("This category is no longer active.", 404);
    const { data, error } = await query.eq("category_id", category.id).maybeSingle();
    if (error) throw error;
    const current = data?.state ?? fresh();
    const next = await change(categories, current, input);
    const result = await db.rpc("commit_waqia_usd_slide", {
      actor_id: profile.id, target_id: category.id, prior: current.revision, document: next,
    });
    if (result.error) throw result.error;
    if (result.data !== true) return json({ error: "This slide changed. Reload before editing." }, 409);
    return json(editable(category, next));
  } catch (error) {
    if (error instanceof SlideError) return json({ error: error.message }, error.status);
    return json({ error: "The slide service is unavailable. Please retry." }, 503);
  }
}
export async function GET(request: Request) { return handle(request); }
export async function POST(request: Request) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (!host || !(origin === "https://" + host || (localWaqiaEditor(host) && origin === "http://" + host))) {
    return json({ error: "Use the SEN website editor." }, 403);
  }
  return handle(request);
}
