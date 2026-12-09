import { isPrivatePortalCookie, privatePortalCookie } from "@/lib/auth/portals";

export function isSenSessionCookie(name: string) {
  return isPrivatePortalCookie(name) || /^sb-[\w-]+-auth-token(?:\.\d+)?$/.test(name);
}

export function senSessionCookieOptions(privatePortal: boolean) {
  return {
    ...(privatePortal ? { name: privatePortalCookie } : {}),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}
