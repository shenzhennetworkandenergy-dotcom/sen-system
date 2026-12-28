import "server-only";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { customer, sessionCookie, challengeCookie, shop, workspace } from "@/lib/waqia/connected.mjs";

export async function context() {
  const h=await headers();
  if(h.get("host")!==shop) notFound();
  const dir=workspace(), jar=await cookies();
  const session=jar.get(sessionCookie)?.value, challenge=jar.get(challengeCookie)?.value;
  return {dir,session,challenge,lang:h.get("x-waqia-lang")==="en"?"en":"zh",profile:customer(dir,session)};
}
export function allowed(req) {
  const h=req.headers;
  return h.get("host")===shop && h.get("origin")==="http://"+shop &&
    (!h.has("sec-fetch-site") || h.get("sec-fetch-site")==="same-origin") &&
    h.get("content-type")?.split(";")[0]==="application/x-www-form-urlencoded" &&
    Number(h.get("content-length"))>0 && Number(h.get("content-length"))<8192;
}
export async function master() {
  workspace();
  const r=await fetch("http://127.0.0.1:46300/api/waqia/connected", {
    headers:{authorization:"Bearer "+process.env.SEN_WAQIA_CATALOG_KEY},cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(!r.ok) throw Error("Catalogue unavailable");
  return r.json();
}
