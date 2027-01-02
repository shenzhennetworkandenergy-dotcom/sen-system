import { NextResponse, type NextRequest } from "next/server";
import { centralOrigin, customerPath } from "@/lib/customers/shenzhen-scope";
import { createServerClient } from "@supabase/ssr";
import { ACCOUNTS_REQUEST_PATH, accountsHost, isAccountsRoute } from "@/lib/murshida-manzil/accounts-routing";
import { propertiesCookieHeader } from "@/lib/murshida-manzil/properties-access";
import { accountDeletionPath } from "@/lib/auth/account-deletion";
import { isPrivatePortalCookie } from "@/lib/auth/portals";
import { isSenSessionCookie, senSessionCookieOptions } from "@/lib/supabase/session-cookies";
import { usdDestination, storefrontPolicy } from "@/lib/waqia-usd/site.mjs";

async function refreshSenSession(request: NextRequest, incoming: Headers) {
  let response = NextResponse.next({ request: { headers: incoming } });
  const privatePortal = request.cookies.getAll().some(({ name }) => isPrivatePortalCookie(name));
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: senSessionCookieOptions(privatePortal),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, cacheHeaders) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          incoming.set("cookie", request.cookies.toString());
          response = NextResponse.next({ request: { headers: incoming } });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(cacheHeaders)) response.headers.set(name, value);
        },
      },
    },
  );
  await supabase.auth.getClaims();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function proxy(request: NextRequest) {
  const incoming = new Headers(request.headers);
  const route = request.nextUrl.pathname;
  if ((route === customerPath || route.startsWith(customerPath + "/")) &&
      !centralOrigin(incoming.get("host"), process.env)) {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  incoming.delete(ACCOUNTS_REQUEST_PATH);
  const host = incoming.get("host")?.split(":")[0].toLowerCase();
  if (host === "waqia.sen.com.bd") {
    const target = usdDestination(route, request.method);
    if (!target) return new NextResponse("Not found", { status: 404 });
    incoming.delete("cookie");
    incoming.delete("authorization");
    const url = request.nextUrl.clone();
    url.pathname = target;
    const options = { request: { headers: incoming } };
    const response = target === route ? NextResponse.next(options) : NextResponse.rewrite(url, options);
    response.headers.set("Content-Security-Policy", storefrontPolicy);
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Frame-Options", "DENY");
    return response;
  }
  if (host === "shenzhenwaqia.sen.com.bd") {
    const path = request.nextUrl.pathname;
    if (!["GET", "HEAD"].includes(request.method) ||
        !(path === "/" || path === "/api/waqia" || path.startsWith("/waqia/"))) {
      return new NextResponse("Not found", { status: 404 });
    }
    incoming.delete("cookie");
    incoming.delete("authorization");
    if (path === "/") {
      const page = request.nextUrl.clone();
      page.pathname = "/waqia/index.html";
      return NextResponse.rewrite(page, { request: { headers: incoming } });
    }
    return NextResponse.next({ request: { headers: incoming } });
  }
  if (!accountsHost(request.headers)) {
    const pageRequest = request.headers.get("accept")?.includes("text/html") ||
      request.headers.get("rsc") === "1" ||
      ["/checkout/powersemi", "/checkout/fashion", "/checkout/al-attara", accountDeletionPath].includes(request.nextUrl.pathname);
    // Refresh before rendering so the renewed cookies are returned to this device.
    if (request.method === "GET" && pageRequest && request.cookies.getAll().some(({ name }) => isSenSessionCookie(name))) {
      return refreshSenSession(request, incoming);
    }
    return NextResponse.next({ request: { headers: incoming } });
  }
  if (!isAccountsRoute(request.nextUrl.pathname)) return new NextResponse("Not found", { status: 404 });
  incoming.set(ACCOUNTS_REQUEST_PATH, request.nextUrl.pathname + request.nextUrl.search);
  incoming.delete("authorization");
  // A member's Properties session cannot authenticate an unrelated ERP Server Action.
  incoming.set("cookie", propertiesCookieHeader(request.headers.get("cookie") ?? ""));
  const response = NextResponse.next({ request: { headers: incoming } });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
