import { context, allowed, master } from "../session";
import { requestQuotes, shop } from "@/lib/waqia/connected.mjs";

export async function POST(req) {
  if(!allowed(req)) return new Response(null,{status:403});
  const {dir,lang,session,profile}=await context();
  const back=(path)=>Response.redirect("http://"+shop+path+"lang="+lang,303);
  if(!profile) return back("/login?");
  const input=new URLSearchParams(await req.text());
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
    requestQuotes(dir,session,lines,catalog,input.get("request"));
    return back("/account?submitted=1&");
  } catch {
    return back("/quote?changed=1&");
  }
}
