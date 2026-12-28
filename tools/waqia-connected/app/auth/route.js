import { NextResponse } from "next/server";
import { normalizeSignInEmail, customerEmailCodeHash, newCustomerEmailCode, sendCustomerEmailCode } from "@/lib/auth/customer-email-code";
import { customerPinPassword } from "@/lib/auth/customer-pin";
import { normalizeCustomerPin } from "@/lib/auth/customer-pin-format";
import { challengeCookie, sessionCookie, pending, login, logout, startCode, verifyCode, hasAccount, shop } from "@/lib/waqia/connected.mjs";
import { context, allowed } from "../session";

const limits=new Map();
function withinLimit(key,limit) {
  const now=Date.now();
  for(const [k,x] of limits) if(x.ends<=now) limits.delete(k);
  if(!limits.has(key)) limits.set(key,{ends:now+300000,hits:0});
  return ++limits.get(key).hits<=limit;
}
export async function POST(req) {
  if(!allowed(req)) return new Response(null,{status:403});
  const {dir,session,challenge,lang,profile}=await context();
  const values=new URLSearchParams(await req.text());
  const form=Object.fromEntries(values);
  const next=["/quote","/cart"].includes(form.next)?form.next:"/account";
  const go=(path,error="")=>{
    const url=new URL(path,"http://"+shop);
    url.searchParams.set("lang",lang);
    if(error) url.searchParams.set("error",error);
    if(next!=="/account" && path==="/login") url.searchParams.set("next",next);
    if(next==="/quote" && form.item) url.searchParams.set("item",form.item.slice(0,1024));
    const r=NextResponse.redirect(url,303);
    r.headers.set("Cache-Control","private, no-store");
    return r;
  };
  const put=(res,name,value,age)=>res.cookies.set(name,value,{httpOnly:true,sameSite:"lax",maxAge:age,path:"/"});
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
  if(!email || !/^[a-z0-9._+-]+@example\.test$/.test(email) || email.length>150) return go("/login","email");
  if(!withinLimit("site",120)||!withinLimit(email,24)) return go("/login","limit");
  if(form.op==="start" || form.op==="resend") {
    const known=form.op==="start" && hasAccount(dir,email);
    if(!known && !withinLimit("delivery:"+email,5)) return go("/login","limit");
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
