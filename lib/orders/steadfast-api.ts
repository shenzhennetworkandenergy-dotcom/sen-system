import "server-only";

import { parseSteadfastHistory } from "./steadfast-events";

export async function getSteadfastHistory(invoice: string, consignment: string | null) {
  const apiKey = process.env.STEADFAST_API_KEY;
  const secretKey = process.env.STEADFAST_SECRET_KEY;
  if (!apiKey || !secretKey || !consignment) return [];
  try {
    const response = await fetch(`https://portal.packzy.com/api/v1/trackings_by_invoice/${encodeURIComponent(invoice)}`, {
      headers: { "Api-Key": apiKey, "Secret-Key": secretKey, Accept: "application/json" },
      next: { revalidate: 300 },
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (response.ok) return parseSteadfastHistory(await response.json(), consignment);
  } catch {
    // The courier link and stored updates are still available when the history API is down.
  }
  return [];
}
