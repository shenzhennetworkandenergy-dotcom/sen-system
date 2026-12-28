import { NextResponse } from "next/server";
import { normalizeSignInEmail, customerEmailCodeHash, newCustomerEmailCode, sendCustomerEmailCode } from "@/lib/auth/customer-email-code";
import { customerPinPassword } from "@/lib/auth/customer-pin";
import { normalizeCustomerPin } from "@/lib/auth/customer-pin-format";
import { challengeCookie, sessionCookie, pending, login, logout, startCode, verifyCode, hasAccount, withinLimit } from "@/lib/waqia/connected.mjs";
import { context, allowed } from "../session";

import { addressAllowed } from "@/lib/waqia/runtime.mjs";

export async function POST(req) {
  if(!allowed(req)) return new Response(null,{status:403});
  const {dir,session,challenge,lang,profile,origin,live,catalogue}=await context();
  const values=new URLSearchParams(await req.text());
  if([...values.keys()].some(k=>!["email","op","pin","next","item",...(catalogue?["order"]:[])].includes(k)||values.getAll(k).length!==1))
    return new Response(null,{status:400});
  const form=Object.fromEntries(values);
  const next=["/quote","/cart"].includes(form.next)?form.next:"/account";
  const go=(path,error="")=>{
    const url=new URL(path,origin);
    url.searchParams.set("lang",lang);
    if(error) url.searchParams.set("error",error);
    if(next!=="/account" && path==="/login") url.searchParams.set("next",next);
    if(next==="/quote" && form.item) url.searchParams.set("item",form.item.slice(0,1024));
    if(catalogue&&next==="/quote"&&form.order&&/^[-a-f0-9]{36}$/i.test(form.order))url.searchParams.set("order",form.order);
    const r=NextResponse.redirect(url,303);
    r.headers.set("Cache-Control","private, no-store");
    return r;
  };
  const put=(res,name,value,age)=>res.cookies.set(name,value,{httpOnly:true,secure:live,sameSite:"lax",maxAge:age,path:"/"});
  const reset=(res)=>{put(res,challengeCookie,"",0);return res;};
  if(form.op==="logout") {
    logout(dir,session);
    const r=go("/");
    put(r,sessionCookie,"",0);
    return reset(r);
  }
  if(profile) return go("/account");
  if(form.op==="change") return reset(go("/login"));
  const current=pending(dir,challenge);
  const email=form.op==="start" ? normalizeSignInEmail(form.email) : current?.email;
  if(!addressAllowed(email,live)) return go("/login","email");
  if(!withinLimit(dir,"site",live?1200:240) || !withinLimit(dir,email,24) ||
      (live && !withinLimit(dir,"ip:"+(req.headers.get("x-waqia-client")||"unknown"),60))) return go("/login","limit");
  if(form.op==="start" || form.op==="resend") {
    const known=form.op==="start" && hasAccount(dir,email);
    if(!known && !withinLimit(dir,"delivery:"+email,5)) return go("/login","limit");
    const pin=newCustomerEmailCode();
    const nonce=startCode(dir,email,k=>known ? "login" : customerEmailCodeHash("shenzhen:"+k,pin));
    if(!known) {
      try { await sendCustomerEmailCode(email,pin,"setup"); } catch { return reset(go("/login","mail")); }
    }
    const r=go("/login");
    put(r,challengeCookie,nonce,300);
    return r;
  }
  if(form.op!=="verify" || !current) return go("/login","expired");
  const pin=normalizeCustomerPin(form.pin);
  if(!pin || pin.length!==4) return go("/login","pin");
  const verifier=customerPinPassword("CN-SZ-WAQIA-01:"+email,pin);
  const token=current.returning ? login(dir,email,verifier) :
    verifyCode(dir,challenge,email,customerEmailCodeHash("shenzhen:"+challenge,pin),verifier);
  if(!token) return go("/login","pin");
  const r=go(next);
  put(r,sessionCookie,token,28800);
  return reset(r);
}
