import { AutomationEditor } from "./automation-editor";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { DashboardShell } from "@/components/dashboard/Shell";
import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { canManage } from "@/lib/attara/access";
import { requireProfile } from "@/lib/auth/session";
import { routes } from "@/lib/constants/routes";
import { getWebsiteSections, isWebsitePage, readWebsiteContent, websiteLabels, websitePages, websitePaths } from "@/lib/public-website/content";
import { websiteImagePath } from "@/lib/public-website/server";
import { bengaliDefaults, websiteAssets } from "@/lib/public-website/presentation";
import { updateWebsiteAction } from "./actions";
import { SubmitButton } from "./submit-button";
import { MenuEditor } from "./menu-editor";
import { usdOfficeEnabled } from "@/lib/waqia-usd/office-access";
import { waqiaEditor } from "@/lib/waqia/access";

export const metadata: Metadata = { title: "Public Website", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const card = "rounded-xl border bg-white p-4 shadow-sm sm:p-5";
const fieldClass = "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const outline = "inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50";

export default async function WebsiteControlPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; success?: string; error?: string }>;
}) {
  const { supabase, profile } = await requireProfile(["admin"]);
  const canManageWaqia = await waqiaEditor(profile, supabase);
  const query = await searchParams;
  const page = isWebsitePage(query.page) ? query.page : "home";
  const { data: row } = await supabase.from("public_website_pages")
    .select("draft,published,previous_published,revision,published_at").eq("page", page).maybeSingle();
  const draft = readWebsiteContent(page, row?.draft);
  const fieldsByName = draft as unknown as Record<string, string>;
  const categories = page === "home" && row ? await getBusinessCategories().catch(() => null) : null;
  const live = readWebsiteContent(page, row?.published);
  const hasChanges = JSON.stringify(draft) !== JSON.stringify(live);
  const canRestore = row?.previous_published != null &&
    JSON.stringify(readWebsiteContent(page, row.previous_published)) !== JSON.stringify(live);
  const status = hasChanges ? "Unpublished changes" : row?.published_at ? "Published" : "Original content";

  return (
    <DashboardShell admin title="Public Website" subtitle="Manage the content visitors see on the SEN website.">
      <nav aria-label="Website pages" className="mb-4 flex flex-wrap gap-2">
        {await canManage(profile) && <form method="post" action="/admin/website/al-attara" className="flex flex-wrap gap-2">
          <button className={outline} type="submit">Al Attara</button>
          <button className={outline} type="submit" formAction="/admin/website/al-attara?section=appearance">Al Attara background</button>
          <button className={outline} type="submit" formAction="/admin/website/al-attara?section=orders">Al Attara orders</button>
          <button className={outline} type="submit" formAction="/admin/website/al-attara?section=withdrawals">Al Attara withdrawals</button>
        </form>}
        {canManageWaqia && <a className={outline} href="/admin/website/waqia">Shenzhen Waqia</a>}
        {canManageWaqia && <a className={outline} href="/admin/website/waqia-usd">Waqia USD · Category slides</a>}
        {canManageWaqia && usdOfficeEnabled() && <a className={outline} href="/admin/website/waqia-company">Waqia · Company &amp; signature</a>}
        {websitePages.map((item) => (
          <Link key={item} href={`${routes.adminWebsite}?page=${item}`} aria-current={page === item ? "page" : undefined}
            className={page === item ? "rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold !text-white" : outline}>
            {websiteLabels[item]}
          </Link>
        ))}
      </nav>
      {query.error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-900">{query.error}</p>}
      {query.success && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{query.success}</p>}
      {!row ? (
        <p role="alert" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Website settings are unavailable. Check that the website database migration has been applied, then reload this page.
        </p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <form key={`${page}-${row.revision}`} action={updateWebsiteAction.bind(null, page, "save")} className="space-y-4">
            <input type="hidden" name="revision" value={row.revision} />
            {page === "automation" && <AutomationEditor content={readWebsiteContent("automation",row.draft)} />}
            {page !== "automation" && getWebsiteSections(page).map(({ title, fields }) => (
              <section key={title} className={card}>
                <h2 className="text-base font-bold text-slate-950">{title}</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {fields.map(([name, label, , maxLength = 180]) => {
                    const translated = Boolean(bengaliDefaults[page]?.[name]);
                    return (
                      <div key={name} className={translated || maxLength > 300 ? "sm:col-span-2" : undefined}>
                        <div className={translated ? "grid gap-3 sm:grid-cols-2" : ""}>
                          {[false, ...(translated ? [true] : [])].map((bn) => {
                            const props = { name: bn ? `bn:${name}` : name, defaultValue: bn ? draft.translations[name] : fieldsByName[name],
                              className: fieldClass, required: !bn, maxLength, lang: bn ? "bn" : "en" };
                            return <label key={String(bn)}>
                              <span className="text-sm font-semibold text-slate-800">{label}{translated ? (bn ? " · বাংলা" : " · EN") : ""}</span>
                              {maxLength > 300 ? <textarea {...props} rows={3} /> :
                                <input {...props} type={name === "email" ? "email" : name === "phone" ? "tel" : "text"} />}
                            </label>;
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            {(page === "home" || page === "header") && <section className={card}>
              <h2 className="text-base font-bold">Website images</h2>
              <p className="mt-1 text-sm text-slate-600">JPG, PNG or WebP, up to 4 MB per upload. Website copies are optimized to 300 KB or less.</p>
              {websiteAssets[page].map(({ key, label, fallback, ratio }) => <div key={key} className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-200 pt-4">
                <Image src={draft[key] ? websiteImagePath(draft[key], true) : fallback} alt="" width={96} height={72} unoptimized
                  className="h-[72px] w-24 rounded-lg border border-slate-200 bg-white object-contain" />
                <div className="min-w-[12rem] flex-1">
                  <label className="block text-sm font-semibold">{label}
                    <input name={key} type="file" accept="image/jpeg,image/png,image/webp" className={fieldClass} />
                  </label>
                  {ratio === "globe" && <p className="mt-1 text-xs text-slate-600">Use a flat 2:1 world map, such as 2048 × 1024.</p>}
                  {draft[key] && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name={`reset:${key}`} />Use the default image</label>}
                </div>
              </div>)}
            </section>}
            {page === "header" && <MenuEditor menu={draft.menu ?? []} />}
            {page === "home" && <section className={card}>
              <h2 className="text-base font-bold">Business categories on the homepage</h2>
              <p className="mt-1 text-sm text-slate-600">Active ERP categories appear automatically. Leave a public name blank to use the category’s existing name.</p>
              {categories && <input type="hidden" name="category-editor" value="1" />}
              {!categories && <p className="mt-3 text-sm text-amber-800">Business categories could not be loaded.</p>}
              {categories?.map((category) => {
                const item = draft.categories?.[category.id];
                return <fieldset key={category.id} className="mt-4 rounded-lg border border-slate-200 p-3">
                  <legend className="px-1 text-sm font-bold">{category.name}</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm font-semibold">English public name<input name={`en:${category.id}`} defaultValue={item?.en} placeholder={category.name} maxLength={100} className={fieldClass} /></label>
                    <label className="text-sm font-semibold">বাংলা নাম<input name={`bn:${category.id}`} defaultValue={item?.bn} maxLength={100} lang="bn" className={fieldClass} /></label>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {item?.image && <Image src={websiteImagePath(item.image, true)} alt="" width={64} height={64} unoptimized className="rounded-lg" />}
                    <div className="min-w-[12rem] flex-1">
                      <label className="text-sm font-semibold">Category image
                        <input name={`image:${category.id}`} type="file" accept="image/jpeg,image/png,image/webp" className={fieldClass} />
                      </label>
                      {item?.image && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name={`reset:image:${category.id}`} />Use the default image</label>}
                    </div>
                  </div>
                </fieldset>;
              })}
              {categories?.length === 0 && <p className="mt-3 text-sm text-slate-600">Add an active business category in the ERP to edit it here.</p>}
            </section>}
            <SubmitButton>Save draft</SubmitButton>
          </form>
          <aside className={`${card} order-first h-fit space-y-4 xl:order-none ${page==="automation"?"xl:sticky xl:top-5":""}`} aria-label="Publishing controls">
            <div>
              <h2 className="text-base font-bold text-slate-950">{websiteLabels[page]}</h2>
              <p className={`mt-1.5 w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${hasChanges ? "bg-amber-100 text-amber-950" : "bg-slate-100 text-slate-700"}`}>{status}</p>
              {row.published_at && (
                <p className="mt-2 text-xs text-slate-600">Last published {new Intl.DateTimeFormat("en-GB", {
                  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka",
                }).format(new Date(row.published_at))} (Dhaka)</p>
              )}
            </div>
            <div className="grid gap-2">
              <a className={outline} href={`${routes.adminWebsite}/preview/${page}`} target="_blank" rel="noreferrer">Preview draft</a>
              <a className={outline} href={page === "automation" && process.env.NODE_ENV === "development" ? "http://127.0.0.1:4386" : websitePaths[page]} target="_blank" rel="noreferrer">View live page</a>
            </div>
            <form action={updateWebsiteAction.bind(null, page, "publish")}>
              <input type="hidden" name="revision" value={row.revision} />
              <SubmitButton disabled={!hasChanges} fullWidth>Publish saved draft</SubmitButton>
            </form>
            <p className="text-xs text-slate-600">Save your edits first. Publishing makes the saved draft visible to all visitors.</p>
            {canRestore && (
              <form action={updateWebsiteAction.bind(null, page, "restore")} className="border-t pt-3">
                <input type="hidden" name="revision" value={row.revision} />
                <SubmitButton secondary fullWidth>Restore previous live version</SubmitButton>
              </form>
            )}
          </aside>
        </div>
      )}
    </DashboardShell>
  );
}
