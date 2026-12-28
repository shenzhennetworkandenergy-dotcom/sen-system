import "server-only";
import { getPaymentOrigin } from "@/lib/payments/eps-config";
import { cookies, headers } from "next/headers";
import { attaraPostPath, openAttaraIntent } from "@/lib/orders/attara-checkout";
import { checkoutIntentSecret } from "@/lib/orders/powersemi-checkout";
import { brandOrigin } from "./access";

// Local review stays on loopback even when production payment settings exist.
export function attaraCheckoutTarget() {
  const shop = brandOrigin();
  if (!shop) return null;
  const local = shop === "http://127.0.0.1:4317";
  let origin = "http://localhost:4318";
  if (!local) {
    try { origin = getPaymentOrigin(); } catch { origin = "https://sen.com.bd"; }
    if (origin !== "https://sen.com.bd" && origin !== "https://www.sen.com.bd") return null;
  }
  return {
    shop, origin, local, action: origin + attaraPostPath,
    cookie: local ? "sen-attara-intent" : "__Host-sen-attara-intent",
  };
}

export async function readAttaraIntent(id: string | undefined) {
  const target = attaraCheckoutTarget();
  if (!target) return null;
  const h = await headers();
  const host = new URL(target.origin).host;
  // The internal render after OTP verification can use Next's backend host.
  // The storefront POST still requires an exact host and origin at entry.
  const followUp = h.get("x-forwarded-host") === host && h.get("origin") === target.origin;
  if (h.get("host") !== host && !followUp) return null;
  const token = (await cookies()).get(target.cookie)?.value;
  return openAttaraIntent(token, id, checkoutIntentSecret());
}

// A stale storefront tab must never start a payment on the subdomain.
export function reopenAttaraProduct(form: FormData) {
  const slug = form.get("slug");
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9_-]{0,239}$/.test(slug)) return new Response(null, { status: 400 });
  return new Response(null, { status: 303, headers: {
    Location: "/products/" + slug + "#purchase", "Cache-Control": "no-store",
  } });
}
