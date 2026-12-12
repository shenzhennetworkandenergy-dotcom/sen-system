import "server-only";

import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { readWebsiteContent, type WebsitePage } from "./content";
import { websiteLanguage } from "./presentation";

export const websiteMediaBucket = "public-website-media";
export const getWebsiteLanguage = cache(async () => websiteLanguage((await cookies()).get("sen-website-language")?.value));

// A separate, anonymous client keeps the rendered content independent of the visitor's session.
export const getPublishedWebsiteContent = cache(async <P extends WebsitePage>(page: P) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return readWebsiteContent(page, null);

  try {
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await db.rpc("get_published_website_page", { requested_page: page })
      .abortSignal(AbortSignal.timeout(4000));
    if (!error) return readWebsiteContent(page, data);
    if (error.code !== "PGRST202") console.warn("Public website content unavailable", page, error.code);
  } catch {
    console.warn("Public website content unavailable", page);
  }
  return readWebsiteContent(page, null);
});

export function websiteImagePath(image: string, draft = false) {
  return `/api/public-website/image/${image}${draft ? "?draft=1" : ""}`;
}
