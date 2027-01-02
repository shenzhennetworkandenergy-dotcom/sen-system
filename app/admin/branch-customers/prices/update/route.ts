import { catalogueEnabled } from "@/lib/waqia/runtime.mjs";
import { shenzhenContext } from "@/lib/customers/shenzhen-server";
import { activeProducts } from "@/lib/waqia/central";
import { setPrice, setProductUsd, connected, workspace } from "@/lib/waqia/connected.mjs";

export async function POST(req:Request) {
  if (!connected(process.env)) return new Response(null,{status:404});
  const {session,origin}=await shenzhenContext();
  const directory=workspace();
  const catalogue=catalogueEnabled(process.env);
  if (req.headers.get("origin")!==origin || req.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded" ||
    !(Number(req.headers.get("content-length"))>0 && Number(req.headers.get("content-length"))<(catalogue?192000:2048)))
    return new Response(null,{status:403});
  const form=new URLSearchParams(await req.text());
  const input=Object.fromEntries(form);
  const zh=["zhName","zhDescription","zhFeatures","zhSpecs"];
  const withCopy=catalogue && zh.every(k=>form.has(k));
  const withUsd=form.has("usd") || form.has("usdRevision");
  const usdOnly=withUsd && !form.has("variant");
  const fields=usdOnly ? ["product","return","usd","usdRevision"] : ["product","variant","revision","unit","expires","available","published","return",
    ...(withCopy?zh:[]),...(withUsd?["usd","usdRevision"]:[])];
  if (form.size!==fields.length || !fields.every(k=>form.has(k)))
    return new Response(null,{status:400});
  if(withUsd)input.usd=input.usd.trim();
  const {items}=await activeProducts();
  const exists=items.some(p=>p.product===input.product && (
    "displayOnly" in p && p.displayOnly ? usdOnly : !usdOnly && p.variant===input.variant
  ));
  if(!exists) return new Response(null,{status:404});
  const product=input.return==="product";
  const url=new URL(product?"/admin/products/"+input.product:"/admin/branch-customers/prices",origin);
  const position=catalogue&&input.return.match(/^list:([1-9]\d{0,5}):(.{0,120})$/u);
  if(position) {
    url.searchParams.set("page",position[1]);
    url.searchParams.set("q",position[2]);
  }
  let result="saved";
  try {
    if(usdOnly) setProductUsd(directory,session,{product:input.product,usd:input.usd,usdRevision:input.usdRevision});
    else setPrice(directory,session,withCopy?{...input,copy:input}:input);
  }
  catch(e) { result=e instanceof Error && ["stale","stock","price"].includes(e.message) ? e.message : "invalid"; }
  url.searchParams.set(product?"waqia":"result",result);
  return Response.redirect(url,303);
}
