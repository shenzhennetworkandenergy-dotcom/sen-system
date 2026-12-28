import { shenzhenContext } from "@/lib/customers/shenzhen-server";
import { activeProducts } from "@/lib/waqia/central";
import { setPrice, localOnly, office } from "@/lib/waqia/connected.mjs";

export async function POST(req:Request) {
  if (!localOnly(process.env) || req.headers.get("host")!==office) return new Response(null,{status:404});
  const {session,origin,directory}=await shenzhenContext();
  if (req.headers.get("origin")!==origin || req.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded" ||
    !(Number(req.headers.get("content-length"))>0 && Number(req.headers.get("content-length"))<2048))
    return new Response(null,{status:403});
  const form=new URLSearchParams(await req.text());
  const input=Object.fromEntries(form);
  if (form.size!==8 || !["product","variant","revision","unit","expires","available","published","return"].every(k=>form.has(k)))
    return new Response(null,{status:400});
  const {items}=await activeProducts();
  if(!items.some(p=>p.product===input.product && p.variant===input.variant)) return new Response(null,{status:404});
  const product=input.return==="product";
  const url=new URL(product?"/admin/products/"+input.product:"/admin/branch-customers/prices",origin);
  let result="saved";
  try { setPrice(directory,session,input); }
  catch(e) { result=e instanceof Error && e.message==="stale" ? "stale" : "invalid"; }
  url.searchParams.set(product?"waqia":"result",result);
  return Response.redirect(url,303);
}
