import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { attaraCheckoutTarget } from "@/lib/attara/order";
import { attaraIntentTtl, attaraResumePath, readAttaraSelection, sealAttaraIntent } from "@/lib/orders/attara-checkout";
import { checkoutIntentSecret } from "@/lib/orders/powersemi-checkout";

// This POST lands on SEN. Only a short-lived selection is saved, never an order or a payment.
export async function POST(request: Request) {
  const target = attaraCheckoutTarget();
  if (!target || request.headers.get("origin") !== target.shop ||
      request.headers.get("host") !== new URL(target.origin).host) {
    return new Response("Invalid checkout origin.", { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return new Response("Invalid checkout request.", { status: 415 });
  }
  if (Number(request.headers.get("content-length")) > 1024) return new Response(null, { status: 413 });
  const body = await request.text().catch(() => "");
  if (body.length > 1024) return new Response(null, { status: 413 });
  const selection = readAttaraSelection(new URLSearchParams(body));
  if (!selection) return new Response("Choose a valid fragrance and quantity.", { status: 400 });

  const id = randomUUID();
  const token = sealAttaraIntent({ ...selection, id, expires: Date.now() + attaraIntentTtl * 1000 }, checkoutIntentSecret());
  const response = new NextResponse(null, { status: 303, headers: {
    Location: attaraResumePath(id), "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
  response.cookies.set(target.cookie, token, {
    httpOnly: true, secure: !target.local, sameSite: "lax", path: "/", maxAge: attaraIntentTtl,
  });
  return response;
}
