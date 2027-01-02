import "server-only";
import sharp from "sharp";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { waqiaEditor } from "@/lib/waqia/access";
import { usdContext } from "./office-access";
import { OfficeError } from "./office";
import { maxLines, type Employee, type Product } from "./office-model";

export async function companyEditor() {
  const ctx = await usdContext();
  if (!(await waqiaEditor(ctx.session.profile, ctx.session.supabase))) notFound();
  return ctx;
}

export async function staff() {
  const db = createSupabaseAdminClient();
  const result: Employee[] = [];
  for (let start = 0; ; ) {
    const { data, count, error } = await db
      .from("profiles")
      .select("id,full_name", { count: "exact" })
      .eq("role", "employee")
      .eq("status", "active")
      .is("archived_at", null)
      .order("full_name")
      .order("id")
      .range(start, start + 199);
    if (error || !data) throw new OfficeError("unavailable");
    for (const row of data)
      if (row.full_name?.trim()) result.push({ id: row.id, name: row.full_name.trim() });
    start += data.length;
    if (!data.length || start >= (count ?? start)) break;
  }
  return result;
}

export async function normalizeSignature(value: unknown) {
  if (value === undefined || value === "") return value;
  if (typeof value !== "string" || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value))
    throw new OfficeError("image");
  try {
    const bytes = Buffer.from(value.split(",")[1], "base64");
    if (bytes.length > 2 * 1024 * 1024) throw Error();
    const image = sharp(bytes, { limitInputPixels: 12000000 });
    if (!["png", "jpeg", "webp"].includes((await image.metadata()).format)) throw Error();
    const png = await image
      .rotate()
      .resize(540, 160, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return "data:image/png;base64," + png.toString("base64");
  } catch {
    throw new OfficeError("image");
  }
}

// Fetch only selected public product images. Nothing is fetched from a client-supplied URL.
export async function quoteItems(products: Product[], lines: { id: string }[]) {
  if (!Array.isArray(lines) || !lines.length || lines.length > maxLines) throw new OfficeError("invalid");
  const ids = new Set(lines.map((l) => l?.id));
  const chosen = products.filter((p) => ids.has(p.id));
  if (chosen.length !== lines.length) throw new OfficeError("price");
  const db = createSupabaseAdminClient();
  async function thumbnail(p: Product) {
    try {
      const { data } = await db
        .from("product_media")
        .select("storage_path,variation_id")
        .eq("product_id", p.product)
        .eq("visibility", "public")
        .eq("media_type", "image")
        .order("is_primary", { ascending: false })
        .order("sort_order");
      const path = (data?.find((m) => m.variation_id === p.id) || data?.find((m) => !m.variation_id))
        ?.storage_path;
      if (!path?.startsWith(p.product + "/") || path.includes("..") || !/^[\w./-]+$/.test(path)) return;
      const { data: file } = await db.storage.from("product-media").download(path);
      if (!file || file.size > 10 * 1024 * 1024) return;
      const img = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25000000 });
      if (!["jpeg", "png", "webp", "avif", "heif"].includes((await img.metadata()).format)) return;
      const bytes = await img
        .rotate()
        .resize(340, 210, { fit: "inside" })
        .flatten({ background: "white" })
        .jpeg({ quality: 87 })
        .toBuffer();
      p.thumbnail = "data:image/jpeg;base64," + bytes.toString("base64");
    } catch {
      /* Product text and link remain available without a photo. */
    }
  }
  for (let start = 0; start < chosen.length; start += 4)
    await Promise.all(chosen.slice(start, start + 4).map(thumbnail));
  return chosen;
}
