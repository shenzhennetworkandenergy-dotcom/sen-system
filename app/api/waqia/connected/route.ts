import { catalogueEnabled } from "@/lib/waqia/runtime.mjs";
import { productImage } from "@/lib/waqia/public-products";
import { activeProducts } from "@/lib/waqia/central";
import { connected, catalogHost, productionPortal } from "@/lib/waqia/runtime.mjs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { initial } from "@/lib/waqia/content.mjs";
import { website } from "@/lib/waqia/banners.mjs";
import { workspace, offers } from "@/lib/waqia/connected.mjs";
export const dynamic="force-dynamic";
export async function GET(req:Request) {
  if (!connected(process.env) || req.headers.get("host")!==catalogHost(process.env) ||
      !process.env.SEN_WAQIA_CATALOG_KEY || req.headers.get("authorization")!=="Bearer "+process.env.SEN_WAQIA_CATALOG_KEY)
    return new Response(null,{status:404});
  try {
    const catalogue=catalogueEnabled(process.env);
    const params=new URL(req.url).searchParams;
    if(catalogue&&params.has("image")) return await productImage(params.get("image")||"");
    const detail=catalogue?params.get("detail")||"":"";
    const {items,categories}=await activeProducts(detail);
    const published=productionPortal(process.env) ? await createSupabaseAdminClient().rpc("published_waqia_website") : null;
    if(published?.error) throw Error("Published content unavailable");
    const content=website(published?.data ?? initial,categories);
    return Response.json({categories,content,items:offers(workspace(),items,catalogue,detail)}, {headers:{"Cache-Control":"private, no-store"}});
  } catch { return new Response(null,{status:503}); }
}
