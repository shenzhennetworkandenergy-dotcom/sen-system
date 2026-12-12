import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomePageView } from "@/components/home/HomePageView";
import { AboutPageView, ContactPageView, NetworkPageView } from "@/components/layout/WebsiteInformationPages";
import { requireProfile } from "@/lib/auth/session";
import { routes } from "@/lib/constants/routes";
import { isWebsitePage, readWebsiteContent, websiteLabels } from "@/lib/public-website/content";
import { getPublishedWebsiteContent } from "@/lib/public-website/server";

export const metadata: Metadata = { title: "Website draft preview", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function WebsiteDraftPreview({ params }: { params: Promise<{ page: string }> }) {
  const { supabase } = await requireProfile(["admin"]);
  const { page } = await params;
  if (!isWebsitePage(page)) notFound();
  const { data } = await supabase.from("public_website_pages").select("draft").eq("page", page).maybeSingle();
  if (!data) notFound();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-5 py-3 text-sm font-semibold text-amber-950">
        <span>{websiteLabels[page]} draft preview · Administrator only</span>
        <a className="underline" href={`${routes.adminWebsite}?page=${page}`}>Back to editor</a>
      </div>
      {page === "home" && <HomePageView content={readWebsiteContent(page, data.draft)} draft />}
      {page === "header" && <HomePageView content={await getPublishedWebsiteContent("home")} headerDraft={readWebsiteContent(page, data.draft)} />}
      {page === "about" && <AboutPageView content={readWebsiteContent(page, data.draft)} />}
      {page === "network" && <NetworkPageView content={readWebsiteContent(page, data.draft)} />}
      {page === "contact" && <ContactPageView content={readWebsiteContent(page, data.draft)} />}
    </>
  );
}
