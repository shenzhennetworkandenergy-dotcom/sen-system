import { NextResponse } from "next/server";

export function proxy(request) {
  const host = "127.0.0.1:46200";
  const origin = request.headers.get("origin");
  if (request.headers.get("host") !== host || (origin && origin !== "http://" + host) ||
      (request.method === "POST" && (!origin || !["/login", "/inbox"].includes(request.nextUrl.pathname)))) {
    return new NextResponse("Local preview only", { status: 403 });
  }
  const { pathname, searchParams } = request.nextUrl;
  const english = searchParams.get("lang") === "en" || (!searchParams.has("lang") &&
    pathname !== "/" && request.cookies.get("waqia_lang")?.value === "en");
  const headers = new Headers(request.headers);
  headers.set("x-waqia-lang", english ? "en" : "zh");
  const result = NextResponse.next({ request: { headers } });
  if (!pathname.includes(".") && !pathname.startsWith("/_next") && request.method === "GET" &&
    (searchParams.has("lang") || pathname === "/")) {
    result.cookies.set("waqia_lang", english ? "en" : "zh", { sameSite: "strict", path: "/" });
  }
  return result;
}
