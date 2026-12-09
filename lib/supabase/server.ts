import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { isPrivatePortalCookie } from "@/lib/auth/portals";
import { senSessionCookieOptions } from "@/lib/supabase/session-cookies";

export async function createSupabaseServerClient(options?: { privatePortal: boolean }) {
  const cookieStore = await cookies();
  const privatePortal = options?.privatePortal ?? cookieStore.getAll().some(({ name }) => isPrivatePortalCookie(name));
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: senSessionCookieOptions(privatePortal),
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); } catch {}
        },
      },
    },
  );
}
