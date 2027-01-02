import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { catalogue } from "./catalog.mjs";
import { connected, workspace } from "../waqia/runtime.mjs";
import { readUsdPrices, publicContact } from "./price-book.mjs";

export type Database = ReturnType<typeof createSupabaseAdminClient>;
const fields = "slug,status,public_catalogue_visible,archived_at,business_category_id,category:business_categories!products_business_category_id_fkey(slug,is_active,archived_at)";

function published(db: Database) {
  return db.from("products").select(`${fields},id,name,short_description,model_number,brands(name)`)
    .eq("status", "active").eq("public_catalogue_visible", true).is("archived_at", null);
}

export async function loadCatalogue(db: Database) {
  const rows: Record<string, unknown>[] = [];
  const size = 200;
  let cursor = "";
  while (true) {
    const query = published(db).order("slug").limit(size);
    const { data, error } = await (cursor ? query.gt("slug", cursor) : query);
    if (error || !data) throw new Error("Catalogue unavailable");
    rows.push(...data);
    if (data.length < size) break;
    const last = data.at(-1)?.slug;
    if (typeof last !== "string" || !last || last === cursor) throw new Error("Invalid catalogue cursor");
    cursor = last;
  }
  if (!connected(process.env)) return catalogue(rows);
  const dir=workspace();
  const result=catalogue(rows,readUsdPrices(dir));
  return {...result,contact:publicContact(dir) ?? result.contact};
}

export async function photoProduct(db: Database, slug: string) {
  return published(db).eq("slug", slug).maybeSingle();
}
