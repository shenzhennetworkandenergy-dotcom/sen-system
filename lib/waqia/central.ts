import { catalogueEnabled } from "./runtime.mjs";
import { publicProducts } from "./public-products";
import "server-only";
import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { uuid } from "@/lib/customers/shenzhen-scope";
import { workspace } from "./connected.mjs";

// Read a narrow master projection. Never bring HQ prices, contacts or warehouse balances into the shop.
export async function activeProducts(detail="") {
  if(catalogueEnabled(process.env))return publicProducts(detail);
  workspace();
  const db=createSupabaseAdminClient();
  const [categories, products]=await Promise.all([
    getBusinessCategories(),
    db.from("products").select("id,sku,name,slug,archived_at,model_number,business_category_id,product_type,status,public_catalogue_visible")
      .eq("status","active").eq("public_catalogue_visible",true).order("sku"),
  ]);
  if(products.error) throw Error("Products unavailable");
  const names=categories.map(({id,name,slug,tagline})=>({id,name,slug,tagline}));
  const visible=(products.data || []).filter(p=>p.status==="active" && p.public_catalogue_visible===true &&
    uuid.test(p.id) && names.some(c=>c.id===p.business_category_id));
  const parents=visible.filter(p=>p.product_type==="variable").map(p=>p.id);
  const variants=parents.length ? await db.from("product_variations").select("id,sku,product_id,status,combination_key")
    .in("product_id",parents).eq("status","active") : {data:[],error:null};
  if(variants.error) throw Error("Variations unavailable");
  const items = visible.flatMap(p=>{
    const shared = {product:p.id,slug:p.archived_at ? "" : String(p.slug||""), name:String(p.name), category:p.business_category_id, model:p.model_number || ""};
    if(p.product_type==="simple") return [{...shared,id:p.id,variant:"",sku:String(p.sku)}];
    return (variants.data||[]).filter(v=>v.product_id===p.id && v.status==="active" && uuid.test(v.id))
      .map(v=>({...shared,id:v.id,variant:v.id,sku:String(v.sku),name:p.name+" · "+v.combination_key}));
  });
  return {categories:names,items};
}
