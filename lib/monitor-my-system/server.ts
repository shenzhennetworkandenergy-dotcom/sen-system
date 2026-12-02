import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getCurrentProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isHlsAsset, setHlsUpstreamQuery, streamPath, type Camera } from "./cameras";

const fields = "id,name,section,source_type";
const privateCache = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export const privateResponse = (message: string | null, status: number) => new Response(message, { status, headers: privateCache });

export async function monitorAdmin() {
  const { user, profile } = await getCurrentProfile();
  return { signedIn: Boolean(user), admin: user && profile?.role === "admin" && profile.status === "active" && !profile.archived_at ? profile : null };
}

export async function loadCameras() {
  const { data, error } = await createSupabaseAdminClient().from("monitor_cameras")
    .select(fields).order("section").order("name");
  if (error) throw new Error("Unable to load camera registry.");
  return data as Camera[];
}

export function newPublishKey() {
  return randomBytes(32).toString("base64url");
}

export const keyHash = (key: string) => createHash("sha256").update(key).digest("hex");

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function loopback(host: string) {
  return host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

function configuredBase(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.pathname !== "/" && url.pathname !== "" || url.username || url.password || url.search || url.hash ? null : url;
  } catch {
    return null;
  }
}

export function publishDestination(id: string, key: string) {
  const base = configuredBase(process.env.MONITOR_MEDIA_PUBLISH_BASE);
  if (!base || !base.hostname || (base.protocol !== "rtmps:" &&
    !(process.env.NODE_ENV !== "production" && base.protocol === "rtmp:" && loopback(base.hostname)))) return null;
  base.pathname = "/" + streamPath(id);
  base.searchParams.set("key", key);
  return base.toString();
}

export const mediaConfigured = () => publishDestination("camera", "configured") !== null;

function internalBase() {
  const base = configuredBase(process.env.MONITOR_MEDIA_HLS_ORIGIN);
  return base?.protocol === "http:" && loopback(base.hostname) ? base : null;
}

function controlBase() {
  const base = configuredBase(process.env.MONITOR_MEDIA_CONTROL_ORIGIN);
  return base?.protocol === "http:" && loopback(base.hostname) ? base : null;
}

export async function readyStreams() {
  const base = controlBase();
  if (!base) return null;
  try {
    const response = await fetch(new URL("/v3/paths/list?itemsPerPage=1000", base), {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(1800),
    });
    if (!response.ok) return null;
    const body: { items?: { name: string; ready: boolean }[] } = await response.json();
    if (!Array.isArray(body.items)) return null;
    return new Set(body.items.filter(item => item.ready === true).map(item => item.name));
  } catch {
    return null;
  }
}

function assetContentType(file: string) {
  if (file.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
  if (file.endsWith(".ts")) return "video/mp2t";
  return "video/mp4";
}

export async function servePlayback(id: string, file: string, requested: URLSearchParams, requestSignal: AbortSignal) {
  if (!isHlsAsset(file)) return privateResponse("Not found", 404);
  const { data, error } = await createSupabaseAdminClient().from("monitor_cameras").select("id").eq("id", id).maybeSingle();
  if (error) return privateResponse("Camera registry unavailable", 503);
  if (!data) return privateResponse("Camera not found", 404);
  const base = internalBase();
  if (!base) return privateResponse("Video service unavailable", 503);

  try {
    const url = new URL(`/${streamPath(id)}/${file}`, base);
    setHlsUpstreamQuery(url, requested);
    const upstream = await fetch(url, {
      cache: "no-store", redirect: "error", signal: AbortSignal.any([requestSignal, AbortSignal.timeout(12000)]),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return privateResponse(upstream.status === 404 ? "Camera is offline" : "Video service unavailable", upstream.status === 404 ? 404 : 502);
    }
    return new Response(upstream.body, { headers: { ...privateCache, "Content-Type": assetContentType(file) } });
  } catch {
    return privateResponse("Video service unavailable", 503);
  }
}

export function allowInternalHls(protocol: unknown, ip: unknown) {
  return protocol === "hls" && typeof ip === "string" && loopback(ip);
}
