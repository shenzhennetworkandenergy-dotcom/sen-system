import "server-only";
import type { Profile, getCurrentProfile } from "@/lib/auth/session";

export async function waqiaEditor(profile: Profile | null, client: Awaited<ReturnType<typeof getCurrentProfile>>["supabase"]) {
  if (!profile || profile.status !== "active" || profile.archived_at ||
      profile.accountRole !== "admin" || profile.role !== "admin") return false;
  const { data, error } = await client.rpc("can_edit_waqia_website");
  return !error && data === true;
}

// Only show a local publication option when the editor and its data both run locally.
export function localWaqiaEditor(host: string | null) {
  return process.env.NODE_ENV === "development" &&
    /^(?:sen\.localhost|localhost|127\.0\.0\.1):\d+$/.test(host ?? "") &&
    /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
}

export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
};
