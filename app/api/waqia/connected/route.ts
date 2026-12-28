import { activeProducts } from "@/lib/waqia/central";
import { localOnly, workspace, offers } from "@/lib/waqia/connected.mjs";
export const dynamic="force-dynamic";
export async function GET(req:Request) {
  if (!localOnly(process.env) || req.headers.get("host")!=="127.0.0.1:46300" ||
      !process.env.SEN_WAQIA_CATALOG_KEY || req.headers.get("authorization")!=="Bearer "+process.env.SEN_WAQIA_CATALOG_KEY)
    return new Response(null,{status:404});
  try {
    const {items,categories}=await activeProducts();
    return Response.json({categories,items:offers(workspace(),items)}, {headers:{"Cache-Control":"private, no-store"}});
  } catch { return new Response(null,{status:503}); }
}
