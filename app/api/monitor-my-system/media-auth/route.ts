import { publishRequestId } from "@/lib/monitor-my-system/cameras";
import { allowInternalHls, keyHash, privateResponse, safeEqual } from "@/lib/monitor-my-system/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type MediaAuthorization = { action?: unknown; path?: unknown; query?: unknown; protocol?: unknown; ip?: unknown };

// MediaMTX calls this for publishers and readers. This endpoint does not
// expose a stream or write records. Only the loopback media proxy can read.
export async function POST(request: Request) {
  let call: MediaAuthorization;
  try {
    const reader = request.body?.getReader();
    if (!reader) return privateResponse(null, 400);
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return privateResponse(null, 413);
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    const parsed: unknown = JSON.parse(body + decoder.decode());
    if (typeof parsed !== "object" || parsed === null) return privateResponse(null, 400);
    call = parsed;
  } catch {
    return privateResponse(null, 400);
  }

  const id = publishRequestId(call.path);
  if (!id) return privateResponse(null, 401);
  if (call.action === "read" && allowInternalHls(call.protocol, call.ip)) return privateResponse(null, 204);
  if (call.action !== "publish" || call.protocol !== "rtmp" || typeof call.query !== "string") {
    return privateResponse(null, 401);
  }

  const keys = new URLSearchParams(call.query).getAll("key");
  if (keys.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(keys[0])) return privateResponse(null, 401);
  const { data, error } = await createSupabaseAdminClient().from("monitor_cameras")
    .select("publish_key_hash").eq("id", id).maybeSingle();
  if (error) return privateResponse(null, 503);
  return privateResponse(null, data && safeEqual(keyHash(keys[0]), data.publish_key_hash) ? 204 : 401);
}
