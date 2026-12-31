"use server";

import { automationPages } from "@/lib/public-website/automation";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { routes } from "@/lib/constants/routes";
import { getWebsiteSections, isWebsitePage, parseWebsiteForm, readWebsiteContent, websitePaths, type WebsitePage } from "@/lib/public-website/content";
import { bengaliDefaults, parseMenuItem, websiteAssets, type WebsitePresentation } from "@/lib/public-website/presentation";
import { prepareWebsiteImage } from "@/lib/public-website/image-upload";
import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { websiteMediaBucket } from "@/lib/public-website/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function result(page: WebsitePage, kind: "success" | "error", message: string): never {
  redirect(`${routes.adminWebsite}?page=${page}&${kind}=${encodeURIComponent(message)}`);
}

type Draft = Record<string, unknown> & WebsitePresentation;

export async function updateWebsiteAction(page: WebsitePage, intent: "save" | "publish" | "restore", form: FormData) {
  const { supabase } = await requireProfile(["admin"]);
  if (!isWebsitePage(page)) redirect(routes.adminWebsite);
  if (intent !== "save" && intent !== "publish" && intent !== "restore") {
    result(page, "error", "Choose a valid website action.");
  }

  const { data: row, error: readError } = await supabase.from("public_website_pages")
    .select("draft,published,previous_published,revision").eq("page", page).maybeSingle();
  if (readError || !row) result(page, "error", "Website content could not be loaded. Try again.");
  if (form.get("revision") !== String(row.revision)) {
    result(page, "error", "This page was changed in another tab. Review the latest version and try again.");
  }

  const update: {
    draft?: Draft;
    published?: unknown;
    previous_published?: unknown;
    published_at?: string;
    revision: number;
  } = { revision: row.revision + 1 };
  const uploaded: string[] = [];
  const cleanupUploads = async () => {
    if (uploaded.length) await createSupabaseAdminClient().storage.from(websiteMediaBucket).remove(uploaded);
  };
  if (intent === "save") {
    const parsed = parseWebsiteForm(page, form);
    if (parsed.error) result(page, "error", parsed.error);
    const old = readWebsiteContent(page, row.draft);
    const translations: Record<string, string> = {};
    for (const { fields } of getWebsiteSections(page)) {
      for (const [name, , , limit = 180] of fields) {
        if (!bengaliDefaults[page]?.[name]) continue;
        const value = form.get(`bn:${name}`);
        if (typeof value === "string") translations[name] = value.trim().slice(0, limit);
      }
    }
    const draft: Draft = { ...parsed.content, translations };
    try {
      async function saveImage(field: string, label: string, ratio: Parameters<typeof prepareWebsiteImage>[1], existing?: string) {
        const file = form.get(field);
        if (!(file instanceof File) || file.size === 0) return form.get(`reset:${field}`) === "on" ? undefined : existing;
        let image: Buffer;
        try { image = await prepareWebsiteImage(file, ratio); }
        catch (error) {
          const detail = error instanceof Error && /^Upload a 2:1/.test(error.message) ? error.message : "Use a readable JPG, PNG or WebP under 4 MB and 24 megapixels.";
          throw new Error(`${label}: ${detail}`);
        }
        const path = `${randomUUID()}.webp`;
        const { error } = await createSupabaseAdminClient().storage.from(websiteMediaBucket)
          .upload(path, image, { contentType: "image/webp" });
        if (error) throw new Error(`${label} could not be uploaded. Try again.`);
        uploaded.push(path);
        return path;
      }
      if (page === "automation") {
        const pages = automationPages(JSON.parse(String(form.get("pages") ?? "null")));
        if (!pages) throw new Error("Use a unique page address and complete the title and text for every page.");
        draft.pages = pages;
      }
      if (page === "header") {
        const raw: unknown = JSON.parse(String(form.get("menu") ?? "null"));
        if (!Array.isArray(raw) || raw.length > 30) throw new Error("The header supports up to 30 menu tabs.");
        const menu = raw.map(parseMenuItem);
        if (menu.some((item) => item === null)) throw new Error("Each menu tab needs an English label and a valid public path such as /about.");
        draft.menu = menu.filter((item) => item !== null);
      }
      if (page === "home" || page === "header" || page === "automation") {
        for (const { key, label, ratio } of websiteAssets[page]) {
          const image = await saveImage(key, label, ratio, old[key]);
          if (image) draft[key] = image;
        }
      }
      if (page === "home") {
        draft.categories = { ...old.categories };
        if (form.has("category-editor") && Array.from(form.keys()).some((key) => key.startsWith("en:"))) {
          const categories = await getBusinessCategories();
          for (const category of categories) {
            const id = category.id;
            if (!form.has(`en:${id}`)) continue;
            const en = String(form.get(`en:${id}`) ?? "").trim().slice(0, 100);
            const bn = String(form.get(`bn:${id}`) ?? "").trim().slice(0, 100);
            const image = await saveImage(`image:${id}`, category.name, "square", old.categories?.[id]?.image);
            if (en || bn || image) draft.categories[id] = { en, bn, ...(image ? { image } : {}) };
            else delete draft.categories[id];
          }
        }
      }
      update.draft = draft;
    } catch (error) {
      await cleanupUploads();
      result(page, "error", error instanceof Error ? error.message : "The draft could not be saved.");
    }
  } else {
    const newContent = intent === "publish" ? row.draft : row.previous_published;
    if (!newContent || JSON.stringify(readWebsiteContent(page, newContent)) === JSON.stringify(readWebsiteContent(page, row.published))) {
      result(page, "error", "There is no different version to publish.");
    }
    update.published = newContent;
    update.previous_published = row.published;
    update.published_at = new Date().toISOString();
    if (intent === "restore" && JSON.stringify(readWebsiteContent(page, row.draft)) === JSON.stringify(readWebsiteContent(page, row.published))) {
      update.draft = newContent as Draft;
    }
  }

  const { data: saved, error } = await supabase.from("public_website_pages").update(update)
    .eq("page", page).eq("revision", row.revision).select("revision").maybeSingle();
  if (error) result(page, "error", "The change could not be saved. Retry after checking the current version.");
  if (!saved) {
    await cleanupUploads();
    result(page, "error", "This page was changed in another tab. Review the latest version and try again.");
  }

  if (intent !== "save") {
    if (page === "header") revalidatePath("/", "layout");
    else revalidatePath(page === "automation" ? "/api/catalog/automation" : websitePaths[page]);
  }
  result(page, "success", {
    save: "Draft saved. Open the draft preview to review it.",
    publish: "Changes published to the public website.",
    restore: "The previous version is live again.",
  }[intent]);
}
