import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { catalogue } from "./catalog.mjs";
import { productDetails } from "./product-details.mjs";
import { connected, workspace } from "../waqia/runtime.mjs";
import { readUsdPrices, publicContact } from "./price-book.mjs";

export type Database = ReturnType<typeof createSupabaseAdminClient>;
const fields = "slug,status,public_catalogue_visible,archived_at,business_category_id,category:business_categories!products_business_category_id_fkey(slug,is_active,archived_at)";

const card = `${fields},id,name,short_description,model_number,brands(name)` as const;
const details = `${fields},sku,model_number,brands(name),manufacturer_part_number,country_of_origin,serial_tracking_required,description,specifications` as const;

function published<Columns extends string>(db: Database, columns: Columns) {
  return db.from("products").select(columns)
    .eq("status", "active").eq("public_catalogue_visible", true).is("archived_at", null);
}

export async function loadProductDetails(db: Database, slug: string) {
  const { data, error } = await published(db, details).eq("slug", slug).maybeSingle();
  if (error) throw new Error("Product details unavailable");
  return productDetails(data);
}

export async function loadCatalogue(db: Database) {
  const rows: Record<string, unknown>[] = [];
  const size = 200;
  let cursor = "";
  while (true) {
    const query = published(db, card).order("slug").limit(size);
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
  return published(db, card).eq("slug", slug).maybeSingle();
}
