import { getCurrentProfile } from "@/lib/auth/session";
import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { prepareWebsiteImage } from "@/lib/public-website/image-upload";
import { waqiaEditor, privateHeaders, localWaqiaEditor } from "@/lib/waqia/access";
import { readBody, editable, fresh, change, InputError } from "@/lib/waqia/model.mjs";
import { licensePreview } from "@/lib/waqia/license.mjs";

export const dynamic = "force-dynamic";
function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateHeaders });
}
async function handle(request: Request) {
  const { supabase, profile } = await getCurrentProfile();
  if (!profile || !await waqiaEditor(profile, supabase)) return json({ error: "Website access required." }, 403);
  const [{ data: row, error }, identityAccess] = await Promise.all([
    supabase.from("waqia_website").select("state").eq("singleton", true).single(),
    supabase.rpc("can_manage_waqia_identity"),
  ]);
  const canManageIdentity = !identityAccess.error && identityAccess.data === true;
  if (error || !row) return json({ error: "Website content unavailable." }, 503);
  const state = row.state ?? fresh();
  const categories = await getBusinessCategories().catch(() => null);
  if (!categories) return json({ error: "SEN categories unavailable. Please retry." }, 503);
  if (request.method === "GET") return json(editable(state, categories, canManageIdentity));
  const upload = request.headers.get("x-waqia");
  if ((upload === "license" || upload === "header") && !canManageIdentity) {
    return json({ error: "SEN super admin access required." }, 403);
  }
  try {
    const input = await readBody(request);
    if (input instanceof File) {
      try {
        if (upload === "license") return json(await licensePreview(input, state.revision));
        const image = await prepareWebsiteImage(input, "source");
        return json({ image: "data:image/webp;base64," + image.toString("base64") });
      } catch {
        return json({ error: "Use a smaller JPG, PNG or WebP image." }, 400);
      }
    }
    const next = await change(state, input, categories, canManageIdentity);
    const result = await createSupabaseAdminClient().rpc("commit_waqia_website", {
      actor_id: profile.id, prior: state.revision, operation: input.action, document: next,
    });
    if (result.error) return json({ error: "The update could not be saved." }, 503);
    if (result.data !== true) return json({ error: "The draft changed. Reload before editing." }, 409);
    return json(editable(next, categories, canManageIdentity));
  } catch (error) {
    if (error instanceof InputError) return json({ error: error.message }, error.status);
    return json({ error: "The website could not be updated." }, 500);
  }
}
export async function GET(request: Request) { return handle(request); }
export async function POST(request: Request) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  const sameHost = origin === "https://" + host || (localWaqiaEditor(host) && origin === "http://" + host);
  if (!host || !sameHost ||
      !["edit", "image", "license", "header"].includes(request.headers.get("x-waqia") ?? "")) {
    return json({ error: "Use the SEN website editor." }, 403);
  }
  return handle(request);
}
