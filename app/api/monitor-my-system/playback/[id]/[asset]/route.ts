import { isCameraId } from "@/lib/monitor-my-system/cameras";
import { monitorAdmin, privateResponse, servePlayback } from "@/lib/monitor-my-system/server";

export async function GET(request: Request, context: { params: Promise<{ id: string; asset: string }> }) {
  const { admin, signedIn } = await monitorAdmin();
  if (!admin) return privateResponse("Administrator access required", signedIn ? 403 : 401);
  const { id, asset } = await context.params;
  if (!isCameraId(id)) return privateResponse("Camera not found", 404);
  return servePlayback(id, asset, new URL(request.url).searchParams, request.signal);
}
