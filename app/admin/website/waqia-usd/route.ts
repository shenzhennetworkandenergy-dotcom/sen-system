import { requireProfile } from "@/lib/auth/session";
import { privateHeaders, waqiaEditor } from "@/lib/waqia/access";
import { editorHtml, editorPolicy } from "@/lib/waqia-usd/editor.mjs";

export const dynamic = "force-dynamic";
export async function GET() {
  const { profile, supabase } = await requireProfile(["admin"]);
  if (!await waqiaEditor(profile, supabase)) {
    return new Response("Forbidden", { status: 403, headers: privateHeaders });
  }
  return new Response(editorHtml(), { headers: {
    ...privateHeaders, "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": editorPolicy,
  } });
}
