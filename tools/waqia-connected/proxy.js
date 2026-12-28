import { NextResponse } from "next/server";

import { connected, storeOrigin, productionPortal } from "../../lib/waqia/runtime.mjs";
export function proxy(request) {
  if(!connected(process.env)) return new NextResponse(null,{status:404});
  const live=productionPortal(process.env);
  const canonical=storeOrigin(process.env), host=new URL(canonical).host;
  const origin = request.headers.get("origin");
  if (request.headers.get("host") !== host || (origin && origin !== canonical) ||
      (live && request.headers.get("x-forwarded-proto") !== "https") ||
      !["GET","HEAD","POST"].includes(request.method) ||
      (request.method === "POST" && (!origin || !["/auth", "/submit"].includes(request.nextUrl.pathname)))) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const { pathname, searchParams } = request.nextUrl;
  const english = searchParams.get("lang") === "en" || (!searchParams.has("lang") &&
    pathname !== "/" && request.cookies.get("waqia_lang")?.value === "en");
  const headers = new Headers(request.headers);
  headers.set("x-waqia-lang", english ? "en" : "zh");
  const result = NextResponse.next({ request: { headers } });
  if (!pathname.startsWith("/_next/") && !pathname.startsWith("/waqia/"))
    result.headers.set("Cache-Control","private, no-store");
  if (!pathname.includes(".") && !pathname.startsWith("/_next") && request.method === "GET" &&
    (searchParams.has("lang") || pathname === "/")) {
    result.cookies.set("waqia_lang", english ? "en" : "zh", { sameSite: "strict", secure:live, path: "/" });
  }
  return result;
}
