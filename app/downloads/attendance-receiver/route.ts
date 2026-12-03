import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import release from "@/config/attendance-receiver-release.json";
import { requireProfile } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  await requireProfile(["admin", "employee"]);

  const path = join(process.cwd(), "private-downloads", "attendance-receiver", release.version, release.fileName);
  const file = await stat(path).catch(() => null);
  if (!file?.isFile() || file.size !== release.bytes) {
    return Response.json(
      { error: "The Windows installer is unavailable. Please retry from Downloads." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const stream = Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${release.fileName}"`,
      "Content-Length": String(file.size),
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
