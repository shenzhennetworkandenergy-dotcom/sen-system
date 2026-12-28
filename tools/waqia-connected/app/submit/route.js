import { context, allowed, master } from "../session";
import { requestQuotes } from "@/lib/waqia/connected.mjs";

export async function POST(req) {
  if(!allowed(req)) return new Response(null,{status:403});
  const {dir,lang,session,profile,origin,catalogue}=await context();
  const back=(path)=>Response.redirect(origin+path+"lang="+lang,303);
  if(!profile) return back("/login?");
  const input=new URLSearchParams(await req.text());
  const order=catalogue&&input.get("intent")==="order";
  if(order&&input.getAll("intent").length===1)input.delete("intent");
  if(Array.from(input.keys()).some(k=>!["request","item","quantity"].includes(k))||input.getAll("request").length!==1)
    return new Response(null,{status:400});
  const quantities=input.getAll("quantity"), items=input.getAll("item");
  if(items.length!==quantities.length) return new Response(null,{status:400});
  try {
    const {items:catalog}=await master();
    const lines=items.map((item,i)=>{
      const [id,revision]=item.split(":");
      if(!/^[1-9]\d{0,5}$/.test(quantities[i])) throw Error("invalid");
      return {id,revision:Number(revision),quantity:Number(quantities[i])};
    });
    requestQuotes(dir,session,lines,catalog,input.get("request"),order?"order":"quote");
    if(order)return back("/account?ordered=1&");
    return back("/account?submitted=1&");
  } catch {
    if(order)return back("/quote?changed=1&order="+encodeURIComponent(items[0]?.split(":")[0]||"missing")+"&");
    return back("/quote?changed=1&");
  }
}
