import {catalogueEnabled,catalogHost} from "@/lib/waqia/runtime.mjs";
import {uuid} from "@/lib/customers/shenzhen-scope";

export async function GET(_req,{params}) {
  const {id}=await params;
  if(!catalogueEnabled(process.env)||!uuid.test(id))return new Response(null,{status:404});
  const upstream=await fetch("http://"+catalogHost(process.env)+"/api/waqia/connected?image="+id,{
    headers:{authorization:"Bearer "+process.env.SEN_WAQIA_CATALOG_KEY},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
  const type=upstream.headers.get("content-type")||"";
  if(!upstream.ok||!/^image\/(jpeg|png|webp|avif|gif)$/.test(type))
    return new Response(null,{status:404});
  return new Response(upstream.body,{headers:{"Content-Type":type,"X-Content-Type-Options":"nosniff","Cache-Control":"private, max-age=120"}});
}
