export const cameraTypes = {
  ip: {
    label: "IP camera",
    connection: "Set the destination in the camera’s RTMP/RTMPS push settings. For a camera that only offers RTSP, use an on-site relay.",
  },
  cctv: {
    label: "CCTV / DVR / NVR",
    connection: "Use an authorized recorder channel. Publish its stream directly if supported, or publish it through an on-site relay.",
  },
  cloud: {
    label: "Cloud camera",
    connection: "Use the provider’s authorized stream export or partner integration through a relay. App-only cameras require provider support.",
  },
} as const;

export type CameraType = keyof typeof cameraTypes;
export type Camera = { id: string; name: string; section: string; source_type: CameraType };
export type Pairing = { cameraId: string; destination: string };
export type RegistrationState = { error?: string; pairing?: Pairing };

const cameraIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isCameraId = (value: string) => cameraIdPattern.test(value);

export function normalizeCamera(form: FormData) {
  function label(field: string, max: number) {
    const value = form.get(field);
    if (typeof value !== "string") throw new Error(`Enter a ${field}.`);
    const trimmed = value.trim().replace(/ +/g, " ");
    if (trimmed.length < 2 || trimmed.length > max || /[\p{Cc}\p{Cf}]/u.test(trimmed)) {
      throw new Error(`Use 2–${max} characters for the ${field}.`);
    }
    return trimmed;
  }
  const type = form.get("source_type");
  if (typeof type !== "string" || !Object.hasOwn(cameraTypes, type)) {
    throw new Error("Choose a camera type.");
  }
  return { name: label("name", 80), section: label("section", 60), source_type: type as CameraType };
}

export const streamPath = (id: string) => `sen-${id}`;
export const playbackPath = (id: string) => `/api/monitor-my-system/playback/${id}/index.m3u8`;

// The browser can request only single-file HLS assets under its selected camera.
export function isHlsAsset(file: string) {
  return /^[a-zA-Z0-9_-]{1,150}\.(?:m3u8|ts|mp4|m4s)$/.test(file);
}

export function setHlsUpstreamQuery(upstream: URL, requested: URLSearchParams) {
  if (upstream.pathname.endsWith("/index.m3u8")) {
    // MediaMTX returns session URLs when its cookie probe runs without a cookie.
    upstream.searchParams.set("cookieCheck", "1");
    return;
  }
  const session = requested.get("session");
  if (session && isCameraId(session)) upstream.searchParams.set("session", session);
  if (!upstream.pathname.endsWith(".m3u8")) return;

  // LL-HLS reload directives belong on media playlists, never on byte assets.
  function directive(name: string) {
    const values = requested.getAll(name);
    return values.length === 1 ? values[0] : "";
  }
  const sequence = directive("_HLS_msn");
  const part = directive("_HLS_part");
  const skip = directive("_HLS_skip");
  if (/^\d{1,10}$/.test(sequence)) {
    upstream.searchParams.set("_HLS_msn", sequence);
    if (/^\d{1,5}$/.test(part)) upstream.searchParams.set("_HLS_part", part);
  }
  if (skip === "YES" || skip === "v2") upstream.searchParams.set("_HLS_skip", skip);
}

export function publishRequestId(path: unknown) {
  if (typeof path !== "string" || !path.startsWith("sen-")) return null;
  const id = path.slice(4);
  return isCameraId(id) ? id : null;
}
