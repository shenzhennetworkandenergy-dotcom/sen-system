import "server-only";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { customer, sessionCookie, challengeCookie, workspace } from "@/lib/waqia/connected.mjs";

import { catalogueEnabled, storeOrigin, productionPortal, requireProductionMail, catalogHost } from "@/lib/waqia/runtime.mjs";

export async function context() {
  const h=await headers();
  const live=productionPortal(process.env), origin=storeOrigin(process.env);
  if(h.get("host")!==new URL(origin).host || (live && h.get("x-forwarded-proto")!=="https")) notFound();
  if(live) requireProductionMail(process.env);
  const dir=workspace(), jar=await cookies();
  const session=jar.get(sessionCookie)?.value, challenge=jar.get(challengeCookie)?.value;
  return {live,origin,dir,catalogue:catalogueEnabled(process.env),session,challenge,lang:h.get("x-waqia-lang")==="en"?"en":"zh",profile:customer(dir,session)};
}
export function allowed(req) {
  const h=req.headers, origin=storeOrigin(process.env);
  return h.get("host")===new URL(origin).host && h.get("origin")===origin &&
    (!productionPortal(process.env)||h.get("x-forwarded-proto")==="https") && !h.has("transfer-encoding") &&
    (!h.has("sec-fetch-site") || h.get("sec-fetch-site")==="same-origin") &&
    h.get("content-type")?.split(";")[0]==="application/x-www-form-urlencoded" &&
    Number(h.get("content-length"))>0 && Number(h.get("content-length"))<8192;
}
export async function master(detail="") {
  workspace();
  const r=await fetch("http://"+catalogHost(process.env)+"/api/waqia/connected"+(detail?"?detail="+encodeURIComponent(detail):""), {
    redirect:"error",
    headers:{authorization:"Bearer "+process.env.SEN_WAQIA_CATALOG_KEY},cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(!r.ok) throw Error("Catalogue unavailable");
  return r.json();
}
