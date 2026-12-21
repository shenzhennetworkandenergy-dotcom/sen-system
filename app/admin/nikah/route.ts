import { randomBytes } from "node:crypto";
import { getCurrentProfile } from "@/lib/auth/session";
import { issuer, receiver, signEntry } from "@/lib/nikah/access";

export const runtime = "nodejs";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "origin",
  "X-Robots-Tag": "noindex, nofollow",
};

export async function POST(request: Request) {
  const forbidden = () => new Response("Open Nikah from your signed-in SEN admin dashboard.", { status: 403, headers });
  if (request.headers.get("origin") !== issuer || request.headers.get("host") !== new URL(issuer).host) {
    return forbidden();
  }
  try {
    const session = await getCurrentProfile();
    if (!session.user) {
      return new Response(null, { status: 303, headers: { ...headers, Location: issuer + "/login?portal=staff" } });
    }
    const ticket = await signEntry(session);
    if (!ticket) return forbidden();

    // Only a compact, short-lived assertion crosses origins. Never forward SEN cookies or use a URL parameter.
    const nonce = randomBytes(18).toString("base64");
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Opening Nikah Muslimeen</title></head><body>
      <form method="post" action="${receiver}" autocomplete="off">
        <input type="hidden" name="ticket" value="${ticket}">
        <noscript><button type="submit">Open Nikah Muslimeen</button></noscript>
      </form>
      <script nonce="${nonce}">document.forms[0].submit()</script>
      </body></html>`, {
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; form-action ${new URL(receiver).origin}; frame-ancestors 'none'; base-uri 'none'`,
      },
    });
  } catch {
    return new Response("Nikah is unavailable. Return to the SEN dashboard and try again.", { status: 503, headers });
  }
}
