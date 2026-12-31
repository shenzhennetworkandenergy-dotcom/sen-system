import { AutomationPreview } from "../../automation-editor";
import type { WebsiteContent } from "@/lib/public-website/content";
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

function StorePreview({store:s}:{store:WebsiteContent<"automation">}) {
  return <main lang="bn" className="mx-auto max-w-6xl space-y-6 p-5">
    <div className="rounded-lg border p-4"><b>{s.seoTitle} · {s.storeStatus}</b><p>{s.seoDescription}</p></div>
    <AutomationPreview content={s} />
    {s.aboutVisibility==="show"&&<section><h2 className="text-xl font-bold">{s.aboutTitle}</h2><p className="whitespace-pre-line">{s.aboutBody}</p></section>}
    {s.contactVisibility==="show"&&<section><h2 className="text-xl font-bold">{s.contactTitle}</h2><p className="whitespace-pre-line">{[s.contactBody,s.person,s.phone,s.email,s.whatsapp,s.address,s.hours,s.facebook,s.mapLink].filter(Boolean).join("\n")}</p></section>}
    {s.pages?.filter(p=>p.visible).map(p=><section key={p.slug}><h2 className="text-xl font-bold">{p.title}</h2><p className="whitespace-pre-line">{p.body}</p></section>)}
  </main>;
}

export default async function WebsiteDraftPreview({ params }: { params: Promise<{ page: string }> }) {
  const { supabase } = await requireProfile(["admin"]);
  const { page } = await params;
  if (!isWebsitePage(page)) notFound();
  const { data } = await supabase.from("public_website_pages").select("draft").eq("page", page).maybeSingle();
  if (!data) notFound();

  const store = page === "automation" ? readWebsiteContent(page, data.draft) : null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-5 py-3 text-sm font-semibold text-amber-950">
        <span>{websiteLabels[page]} draft preview · Administrator only</span>
        <a className="underline" href={`${routes.adminWebsite}?page=${page}`}>Back to editor</a>
      </div>
      {store && <StorePreview store={store} />}
      {page === "home" && <HomePageView content={readWebsiteContent(page, data.draft)} draft />}
      {page === "header" && <HomePageView content={await getPublishedWebsiteContent("home")} headerDraft={readWebsiteContent(page, data.draft)} />}
      {page === "about" && <AboutPageView content={readWebsiteContent(page, data.draft)} />}
      {page === "network" && <NetworkPageView content={readWebsiteContent(page, data.draft)} />}
      {page === "contact" && <ContactPageView content={readWebsiteContent(page, data.draft)} />}
    </>
  );
}
