import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasReview, matchesReview, visibleProduct } from "@/lib/waqia-usd/catalog.mjs";
import { photoProduct } from "@/lib/waqia-usd/products";

export const dynamic = "force-dynamic";
const staticFiles = new Map([
  ["dell-poweredge-r630-e5-2680-v4", "dell-r630.png"],
  ["dell-poweredge-r740xd", "dell-r740xd.png"],
  ["dell-poweredge-r760", "dell-r760.png"],
  ["supermicro-sys-2028tp-httr-4-node", "supermicro-sys-2028tp-httr.png"],
  ["supermicro-sys-2029gp-tr", "supermicro-sys-2029gp-tr.png"],
]);

const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!hasReview(slug)) return missing();
  try {
    const db = createSupabaseAdminClient();
    const product = await photoProduct(db, slug);
    if (product.error) throw product.error;
    if (!product.data || !visibleProduct(product.data)) return missing();
    const { data, error } = await db.from("product_media").select("storage_path")
      .eq("product_id", product.data.id).eq("visibility", "public").eq("media_type", "image")
      .order("is_primary", { ascending: false, nullsFirst: false }).order("sort_order").limit(1);
    if (error) throw error;

    let bytes: Uint8Array<ArrayBuffer>;
    const path = data?.[0]?.storage_path;
    const fallback = staticFiles.get(slug);
    if (path && /^[\w-]+\/[\w.-]+\.(?:webp|jpe?g|png)$/i.test(path)) {
      const image = await db.storage.from("product-media").download(path);
      if (image.error || !image.data || image.data.size > 12_000_000) return missing();
      bytes = new Uint8Array(await image.data.arrayBuffer());
    } else if (!path && fallback) {
      bytes = new Uint8Array(await readFile(join(process.cwd(), "public/products/servers", fallback)));
    } else return missing();
    if (!matchesReview(slug, bytes)) return missing();
    const type = bytes[0] === 0x89 ? "png" : bytes[0] === 0xff ? "jpeg" : "webp";
    return new Response(bytes, { headers: {
      "Content-Type": "image/" + type, "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=300, must-revalidate",
    } });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
