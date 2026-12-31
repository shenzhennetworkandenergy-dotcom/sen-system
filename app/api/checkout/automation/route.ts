import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { checkoutIntentSecret } from "@/lib/orders/powersemi-checkout";
import { cookieName, lifetime, local, seal, storeOrigin, validIntent, type Intent } from "@/lib/orders/automation";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== storeOrigin) return new Response("Forbidden", { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return new Response("Invalid format", { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 6000) return new Response(null,{status:413});
  const body = await request.text();
  if (body.length > 6000) return new Response(null,{status:413});
  const params = new URLSearchParams(body);
  const purpose = params.get("purpose");
  if (purpose !== "quote" && purpose !== "cart") return new Response(null,{status:400});
  let lines;
  try { lines = JSON.parse(params.get("lines") ?? "null"); } catch { return new Response(null,{status:400}); }
  const intent: Intent = { id:randomUUID(), purpose, lines, expires: Date.now()+lifetime*1000 };
  if (!validIntent(intent)) return new Response("Invalid selection.",{status:400});
  const token = seal(intent,checkoutIntentSecret());
  if (token.length > 3850) return new Response("Select fewer items.",{status:413});
  const response = new NextResponse(null,{ status:303, headers:{
    Location: "/checkout/automation?request="+intent.id,"Cache-Control":"no-store",
  }});
  response.cookies.set(cookieName,token,{httpOnly:true,secure:!local,sameSite:"lax",path:"/",maxAge:lifetime});
  return response;
}
