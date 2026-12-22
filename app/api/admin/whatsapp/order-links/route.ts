import { getCurrentProfile } from "@/lib/auth/session";
import { getPaymentOrigin } from "@/lib/payments/eps-config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isOrderId, orderCartPath, validOrderLines } from "@/lib/whatsapp/cart-link";
import { cartCustomer } from "@/lib/whatsapp/cart-link-server";
import { WhatsappFailure } from "@/lib/whatsapp/cloud";
import { whatsappDirectoryForActor } from "@/lib/whatsapp/directory";
import { normalizeRecipient } from "@/lib/whatsapp/messages";
import { sendOnce } from "@/lib/whatsapp/outbox";
import { isWhatsappSameOrigin } from "@/lib/whatsapp/security";
import {
  createCloudClient, hasCompanyWhatsappAccess, hasOpenWhatsappReplyWindow, readWhatsappJson,
  whatsappConnectionConfiguration, whatsappInboxConfiguration, whatsappOutboxDirectory,
} from "@/lib/whatsapp/server";

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!isWhatsappSameOrigin(request)) return json({ error: "Request not allowed." }, 403);
  const { profile } = await getCurrentProfile();
  if (!profile || !await hasCompanyWhatsappAccess(profile)) return json({ error: "WhatsApp access required." }, 403);
  const inbox = whatsappInboxConfiguration();
  if (!inbox) return json({ error: "Connect the WhatsApp inbox first." }, 503);
  let data: Record<string, unknown>;
  let to: string;
  try {
    data = await readWhatsappJson(request) as Record<string, unknown>;
    to = normalizeRecipient(typeof data.to === "string" ? data.to : "");
  } catch { return json({ error: "Invalid order request." }, 400); }

  try {
    const [contact] = await whatsappDirectoryForActor(profile, inbox.phoneId, { recipient: to });
    const customerId = contact?.customer_profile_id;
    if (!customerId || contact.recipient !== to || customerId !== data.customerId) {
      return json({ error: "Check the linked customer and reopen the conversation." }, 403);
    }
    const db = createSupabaseAdminClient();
    if (data.mode === "customer" || data.mode === "save") {
      const customer = await cartCustomer(customerId);
      if (!customer) return json({ error: "Link an active customer with a verified login email first." }, 422);
      if (data.mode === "customer") {
        const email = profile.role === "admin" ? customer.email : customer.email.replace(/^(.).*@/, "$1…@");
        return json({ name: customer.name, email });
      }
    }
    if (data.mode === "search" && typeof data.query === "string" && data.query.trim() && data.query.length <= 80) {
      const { data: products, error } = await db.rpc("whatsapp_cart_search", { customer_id: customerId, search_term: data.query });
      if (error) throw error;
      return json({ products });
    }

    // Use the configured checkout origin, never a user-supplied host.
    const origin = getPaymentOrigin();
    if (data.mode === "save" && isOrderId(data.requestId) && validOrderLines(data.lines)) {
      const { data: id, error } = await db.rpc("prepare_whatsapp_cart", {
        actor_id: profile.id, customer_id: customerId, phone_id: inbox.phoneId, destination: to,
        operation_id: data.requestId,
        lines: data.lines.map(({ product_id, variation_id, quantity, price, existing }) =>
          ({ product_id, variation_id, quantity, price, existing })),
      });
      if (error?.code === "P0001") return json({ error: error.message }, 422);
      if (error || !isOrderId(id)) throw new Error();
      return json({ id, url: origin + orderCartPath(id) });
    }

    if (data.mode === "send" && isOrderId(data.id)) {
      const config = whatsappConnectionConfiguration();
      const outbox = whatsappOutboxDirectory();
      if (!config || !outbox || !await hasOpenWhatsappReplyWindow(inbox.phoneId, to)) {
        return json({ error: "WhatsApp replies are unavailable. Copy the link instead." }, 422);
      }
      const { data: link, error } = await db.from("whatsapp_cart_links").select("id")
        .eq("id", data.id).eq("created_by", profile.id).eq("profile_id", customerId).eq("recipient", to)
        .is("order_id", null).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (error || !link) return json({ error: "Order link unavailable." }, 422);
      const message = { kind: "text" as const, to,
        text: "Your SEN cart is ready. Review your items and pay online with EPS within 24 hours.\n" + origin + orderCartPath(link.id) };
      const cloud = createCloudClient(config);
      await cloud.verifySender();
      await sendOnce(outbox, profile.id, link.id, message, () => cloud.send(message));
      return json({ accepted: true });
    }
    return json({ error: "Check the products and quantities." }, 400);
  } catch (error) {
    if (error instanceof WhatsappFailure) return json({ error: error.message }, 422);
    return json({ error: "Could not confirm the request. Check the cart and WhatsApp connection." }, 503);
  }
}
