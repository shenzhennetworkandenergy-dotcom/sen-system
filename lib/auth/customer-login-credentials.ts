import "server-only";

import { randomBytes } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { powerSemiAuthDomain } from "./powersemi-credentials";

export function customerLoginEmail(profileEmail: string | null, account: User | null | undefined) {
  const email = profileEmail?.trim();
  if (
    !email || !account?.email_confirmed_at ||
    account.email?.toLowerCase() !== email.toLowerCase() ||
    account.app_metadata.powersemi_username ||
    email.toLowerCase().endsWith(powerSemiAuthDomain)
  ) return null;

  return email;
}

export function generateCustomerPassword() {
  return `Aa1!${randomBytes(12).toString("base64url")}`;
}
