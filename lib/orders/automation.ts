import { createHmac, timingSafeEqual } from "node:crypto";

export type Choice = [string, number, number, string];
export type Intent = { id: string; purpose: "quote" | "cart"; lines: Choice[]; expires: number };
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
export const local = process.env.NODE_ENV === "development";
export const storeOrigin = local ? "http://127.0.0.1:4386" : "https://automation.sen.com.bd";
export const cookieName = local ? "sen-automation" : "__Host-sen-automation";
export const lifetime = 1800;

export function validIntent(data: Intent) {
  if (!data || !uuid.test(data.id) || !["quote","cart"].includes(data.purpose) ||
    !Array.isArray(data.lines) || !data.lines.length || data.lines.length > 40 ||
    !Number.isSafeInteger(data.expires) || data.expires <= Date.now()) return false;
  const seen = new Set<string>();
  return data.lines.every(line => {
    if (!Array.isArray(line) || line.length !== 4) return false;
    const [id, quantity, price, currency] = line;
    if (typeof id !== "string" || !uuid.test(id) || seen.has(id)) return false;
    seen.add(id);
    return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= (data.purpose === "cart" ? 99 : 1000000) &&
      Number.isFinite(price) && price >= 0 && typeof currency === "string" && /^[A-Z]{3}$/.test(currency) &&
      currency === data.lines[0][3] && (data.purpose !== "cart" || currency === "BDT");
  });
}
function signature(body: string, key: string) {
  return createHmac("sha256",key).update("sen-automation-v1:" + body).digest("base64url");
}
export function seal(data: Intent, key: string) {
  const body = Buffer.from(JSON.stringify(data)).toString("base64url");
  return body + "." + signature(body,key);
}
export function unseal(token: string, id: string | undefined, key: string): Intent | null {
  try {
    const [body, mac, extra] = token.split(".");
    if (extra !== undefined || !timingSafeEqual(Buffer.from(mac),Buffer.from(signature(body,key)))) return null;
    const data: Intent = JSON.parse(Buffer.from(body,"base64url").toString());
    return data.id === id && validIntent(data) ? data : null;
  } catch { return null; }
}
