import { getCurrentProfile } from "@/lib/auth/session";
import { watchCourier } from "@/lib/orders/courier-notifications";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { profile } = await getCurrentProfile();
  if (!profile || profile.archived_at || profile.status !== "active" || !["customer", "admin"].includes(profile.role)) {
    return new Response(null, { status: 403 });
  }
  const encoder = new TextEncoder();
  let dispose: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (packet: string) => controller.enqueue(encoder.encode(packet + "\n\n"));
      const unwatch = watchCourier(profile.id, () => send("data: refresh"));
      const beat = setInterval(() => send(": heartbeat"), 20_000);
      const expire = setTimeout(close, 240_000);
      function close() {
        dispose();
        controller.close();
      }
      dispose = () => {
        unwatch();
        clearInterval(beat);
        clearTimeout(expire);
        request.signal.removeEventListener("abort", close);
      };
      if (request.signal.aborted) return close();
      request.signal.addEventListener("abort", close, { once: true });
      send("retry: 5000");
    },
    cancel() { dispose(); },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream", "Cache-Control": "private, no-cache, no-store, no-transform", "X-Accel-Buffering": "no",
  } });
}
