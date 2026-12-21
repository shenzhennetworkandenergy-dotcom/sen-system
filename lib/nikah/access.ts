import "server-only";
import { createPrivateKey, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import type { getCurrentProfile } from "@/lib/auth/session";

type Session = Awaited<ReturnType<typeof getCurrentProfile>>;
const local = process.env.NODE_ENV === "development" &&
  process.env.SEN_NIKAH_LOCAL_PREVIEW === "1" &&
  /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");

export const issuer = local ? "http://127.0.0.1:5361" : "https://www.sen.com.bd";
export const receiver = (local ? "http://localhost:5362" : "https://nikah.sen.com.bd") + "/api/sen/enter";

export function canOpenNikah({ user, profile }: Pick<Session, "user" | "profile">) {
  const subject = process.env.SEN_NIKAH_ADMIN_ID;
  return Boolean(process.env.SEN_NIKAH_PRIVATE_KEY && subject &&
    user && user.id === subject && user.email_confirmed_at && !user.is_anonymous &&
    !user.app_metadata.powersemi_username &&
    profile && profile.id === user.id && profile.status === "active" && !profile.archived_at &&
    profile.accountRole === "admin" && profile.role === "admin");
}

export async function signEntry(session: Session) {
  if (!session.user || !canOpenNikah(session)) return null;
  const key = createPrivateKey({
    key: Buffer.from(process.env.SEN_NIKAH_PRIVATE_KEY!, "base64"), format: "der", type: "pkcs8",
  });
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Invalid admin signing key");
  return new SignJWT({})
    .setProtectedHeader({ alg: "EdDSA", typ: "sen-nikah-entry+jwt" })
    .setIssuer(issuer).setAudience(receiver).setSubject(session.user.id)
    .setJti(randomUUID()).setIssuedAt().setExpirationTime("45s").sign(key);
}
