import { catalogueEnabled } from "@/lib/waqia/runtime.mjs";
import { shenzhenContext } from "@/lib/customers/shenzhen-server";
import { activeProducts } from "@/lib/waqia/central";
import { setPrice, connected, workspace } from "@/lib/waqia/connected.mjs";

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
  if (form.size!==(withCopy?12:8) || !["product","variant","revision","unit","expires","available","published","return"].every(k=>form.has(k)))
    return new Response(null,{status:400});
  const {items}=await activeProducts();
  if(!items.some(p=>!("displayOnly" in p&&p.displayOnly)&&p.product===input.product && p.variant===input.variant)) return new Response(null,{status:404});
  const product=input.return==="product";
  const url=new URL(product?"/admin/products/"+input.product:"/admin/branch-customers/prices",origin);
  const position=catalogue&&input.return.match(/^list:([1-9]\d{0,5}):(.{0,120})$/u);
  if(position) {
    url.searchParams.set("page",position[1]);
    url.searchParams.set("q",position[2]);
  }
  let result="saved";
  try { setPrice(directory,session,withCopy?{...input,copy:input}:input); }
  catch(e) { result=e instanceof Error && ["stale","stock"].includes(e.message) ? e.message : "invalid"; }
  url.searchParams.set(product?"waqia":"result",result);
  return Response.redirect(url,303);
}
