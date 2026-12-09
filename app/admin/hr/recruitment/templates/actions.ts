"use server";

import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  isRecruitmentTemplateKind, normalizeRecruitmentTemplate, recruitmentTemplatePath,
  templateEditorHref, type RecruitmentTemplateKind,
} from "@/lib/hr/recruitment-template-design";
import { getRecruitmentTemplate } from "@/lib/hr/recruitment-template-data";

function templateNotice(kind: RecruitmentTemplateKind, type: "error" | "success", message: string): never {
  redirect(`${templateEditorHref(kind)}&${type}=${encodeURIComponent(message)}`);
}

async function printArtwork(file: File, kind: RecruitmentTemplateKind) {
  if (file.size > 2 * 1024 * 1024) throw new Error("Upload a PNG or JPEG of 2 MB or less.");
  const input = Buffer.from(await file.arrayBuffer());
  const image = sharp(input, { limitInputPixels: 16_000_000 });
  const metadata = await image.metadata().catch(() => null);
  if (!metadata?.format || !["png", "jpeg"].includes(metadata.format)) {
    throw new Error("Use a readable PNG or JPEG for the template artwork.");
  }
  const cleaned = await image.rotate().resize({ width: kind === "application" ? 1800 : 1200, height: 1000, fit: "inside", withoutEnlargement: true })
    .png({ palette: true }).toBuffer().catch(() => null);
  if (!cleaned || cleaned.length > 1_050_000) throw new Error("The artwork could not be saved. Try a smaller PNG or JPEG.");
  return cleaned.toString("base64");
}

export async function saveRecruitmentTemplate(form: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const kind = String(form.get("kind") ?? "");
  if (!isRecruitmentTemplateKind(kind)) redirect(recruitmentTemplatePath);

  const currentVersion = Number(form.get("current_version"));
  const sourceVersion = Number(form.get("source_version"));
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  if (!name) templateNotice(kind, "error", "Enter a name for this template.");
  if (!Number.isSafeInteger(currentVersion) || !Number.isSafeInteger(sourceVersion) || sourceVersion < 1) {
    templateNotice(kind, "error", "Select a valid template version.");
  }
  const [current, source] = await Promise.all([getRecruitmentTemplate(kind), getRecruitmentTemplate(kind, { version: sourceVersion })]);
  if (!current || !source) templateNotice(kind, "error", "The template could not be loaded.");
  if (current.version !== currentVersion) templateNotice(kind, "error", "A newer version was saved. Review it before publishing your changes.");

  const file = form.get("artwork");
  let artwork = form.get("remove_artwork") === "yes" ? null : source.artwork_png;
  if (file instanceof File && file.size) {
    try {
      artwork = await printArtwork(file, kind);
    } catch (error) {
      templateNotice(kind, "error", error instanceof Error ? error.message : "Unable to read the artwork.");
    }
  }
  const design = normalizeRecruitmentTemplate(kind, {
    title: form.get("title"), company: form.get("company"), accent: form.get("accent"), ink: form.get("ink"),
    showBrand: form.get("show_brand") === "yes", columns: Number(form.get("columns")),
    textLeft: Number(form.get("text_left")), textTop: Number(form.get("text_top")), textWidth: Number(form.get("text_width")),
    nameSize: Number(form.get("name_size")), alignment: form.get("alignment"), photoSide: form.get("photo_side"),
    contactLine: form.get("contact_line"), addressLine: form.get("address_line"), showWorkEmail: form.get("show_work_email") === "yes",
  });
  const result = await createSupabaseAdminClient().from("hr_recruitment_document_templates").insert({
    kind, version: current.version + 1, name, design, artwork_png: artwork, created_by: profile.id,
  });
  if (result.error) {
    templateNotice(kind, "error", result.error.code === "23505" ? "A newer version was saved. Review it before publishing." : "Unable to save the template.");
  }
  revalidatePath(recruitmentTemplatePath);
  templateNotice(kind, "success", `Version ${current.version + 1} is now active.`);
}
