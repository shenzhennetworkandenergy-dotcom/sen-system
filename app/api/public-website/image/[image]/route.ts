import { getCurrentProfile } from "@/lib/auth/session";
import { isWebsiteImage, readWebsiteContent } from "@/lib/public-website/content";
import { referencedWebsiteImages } from "@/lib/public-website/presentation";
import { getPublishedWebsiteContent, websiteMediaBucket } from "@/lib/public-website/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request, { params }: { params: Promise<{ image: string }> }) {
  const { image } = await params;
  const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!isWebsiteImage(image)) return notFound();

  const draft = new URL(request.url).searchParams.get("draft") === "1";
  if (draft) {
    const { profile, supabase } = await getCurrentProfile();
    if (profile?.role !== "admin" || profile.status !== "active" || profile.archived_at) return notFound();
    const { data } = await supabase.from("public_website_pages").select("page,draft").in("page", ["home", "header", "automation"]);
    if (!data?.some((row) => referencedWebsiteImages(readWebsiteContent(row.page === "automation" ? "automation" : row.page === "home" ? "home" : "header", row.draft)).includes(image))) return notFound();
  } else {
    const published = await Promise.all([getPublishedWebsiteContent("home"), getPublishedWebsiteContent("header"), getPublishedWebsiteContent("automation")]);
    if (!published.some((content) => referencedWebsiteImages(content).includes(image))) return notFound();
  }

  const { data, error } = await createSupabaseAdminClient().storage.from(websiteMediaBucket).download(image);
  if (error) return notFound();
  return new Response(data, {
    headers: {
      "Content-Type": image.endsWith(".webp") ? "image/webp" : "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": draft ? "private, no-store" : "public, max-age=300",
    },
  });
}
