import Image from "next/image";
import { websiteImagePath } from "@/lib/public-website/server";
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

  const store = page === "automation" ? readWebsiteContent(page, data.draft) : null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-5 py-3 text-sm font-semibold text-amber-950">
        <span>{websiteLabels[page]} draft preview · Administrator only</span>
        <a className="underline" href={`${routes.adminWebsite}?page=${page}`}>Back to editor</a>
      </div>
      {store && <main lang="bn" className="mx-auto max-w-6xl p-6 text-slate-900">
        <span>{store.delivery} · {store.storeStatus}</span>
        <Image unoptimized alt="SEN Automation" width={160} height={58} src={store.logo ? websiteImagePath(store.logo,true) : "/website/automation.svg"} />
        <section className="relative my-5 overflow-hidden rounded-xl bg-slate-50 p-10">
          <Image unoptimized alt="" fill className="object-contain object-right" src={store.background ? websiteImagePath(store.background,true) : "/website/automation.webp"} />
          <div className="relative max-w-md bg-white/80 p-4"><p>{store.eyebrow}</p>
            <h1 className="my-4 text-5xl font-bold">{store.title}<br/>{store.secondLine} <strong className="text-orange-600">{store.titleAccent}</strong></h1>
            <p>{store.description}</p><p className="mt-4 font-bold">{store.browseLabel} · {store.quoteLabel}</p>
          </div>
        </section>
        <p>{store.searchLabel}</p><h2 className="my-5 text-2xl font-bold">{store.brandsLabel} · {store.productsLabel}</h2>
        <p>{store.helpTitle} {store.helpText} {store.helpLabel}</p><footer>{store.footer}</footer>
      </main>}
      {page === "home" && <HomePageView content={readWebsiteContent(page, data.draft)} draft />}
      {page === "header" && <HomePageView content={await getPublishedWebsiteContent("home")} headerDraft={readWebsiteContent(page, data.draft)} />}
      {page === "about" && <AboutPageView content={readWebsiteContent(page, data.draft)} />}
      {page === "network" && <NetworkPageView content={readWebsiteContent(page, data.draft)} />}
      {page === "contact" && <ContactPageView content={readWebsiteContent(page, data.draft)} />}
    </>
  );
}
