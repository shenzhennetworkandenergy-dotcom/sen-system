import { requireProfile } from "@/lib/auth/session";
import { privateHeaders, waqiaEditor, localWaqiaEditor } from "@/lib/waqia/access";
import { editorHtml } from "@/lib/waqia/editor-html";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { profile, supabase } = await requireProfile(["admin"]);
  if (!await waqiaEditor(profile, supabase)) return new Response("Forbidden", { status: 403, headers: privateHeaders });
  const html = localWaqiaEditor(request.headers.get("host"))
    ? editorHtml.replace('<html lang="en">', '<html lang="en" data-local>')
    : editorHtml;
  return new Response(html, { headers: {
    ...privateHeaders, "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  } });
}
