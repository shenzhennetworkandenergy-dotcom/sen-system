import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  fashionIntentCookie, fashionIntentTtl, fashionLocalMode, fashionResumePath, isFashionOrigin,
  readFashionSelection, sealFashionIntent,
} from "@/lib/orders/fashion-checkout";
import { checkoutIntentSecret } from "@/lib/orders/powersemi-checkout";
import { getPaymentOrigin } from "@/lib/payments/eps-config";

export async function POST(request: Request) {
  const paymentOrigin = getPaymentOrigin();
  const local = fashionLocalMode(paymentOrigin, process.env.EPS_LIVE_ENABLED === "true");
  if (!isFashionOrigin(request.headers.get("origin"), local)) {
    return new Response("Checkout origin is not allowed.", { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return new Response("Invalid checkout request.", { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 1024) {
    return new Response("Checkout payload is too large.", { status: 413 });
  }
  const body = await request.text().catch(() => "");
  if (body.length > 1024) return new Response("Checkout payload is too large.", { status: 413 });
  const selection = readFashionSelection(new URLSearchParams(body));
  if (!selection) return new Response("Choose a valid product and quantity on SEN Fashion.", { status: 400 });

  const id = randomUUID();
  const token = sealFashionIntent({ ...selection, id, expires: Date.now() + fashionIntentTtl * 1000 }, checkoutIntentSecret());
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: fashionResumePath(id), "Cache-Control": "no-store" },
  });
  response.cookies.set(fashionIntentCookie(local), token, {
    httpOnly: true, secure: !local, sameSite: "lax", path: "/", maxAge: fashionIntentTtl,
  });
  return response;
}
