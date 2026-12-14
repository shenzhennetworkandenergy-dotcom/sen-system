import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  isHlsAsset, normalizeCamera, playbackPath, publishRequestId, setHlsUpstreamQuery, streamPath,
} from "../lib/monitor-my-system/cameras.ts";

const id = "66bd8d18-fb71-4185-a44a-8dedb90001f9";

function cameraForm(type = "ip", name = " Gate  1 ", section = " Warehouse ") {
  const form = new FormData();
  form.set("name", name);
  form.set("section", section);
  form.set("source_type", type);
  return form;
}

test("registers the three supported source categories and normalizes names", () => {
  for (const type of ["ip", "cctv", "cloud"]) {
    assert.deepEqual(normalizeCamera(cameraForm(type)), { name: "Gate 1", section: "Warehouse", source_type: type });
  }
  assert.equal(normalizeCamera(cameraForm("ip", "সামনের গেট")).name, "সামনের গেট");
});

test("rejects unknown categories, blank or overlong labels, and control characters", () => {
  for (const invalid of [
    cameraForm("toString"), cameraForm("rtsp://127.0.0.1"), cameraForm("ip", "  "),
    cameraForm("ip", "a".repeat(81)), cameraForm("ip", "Gate\n1"),
  ]) assert.throws(() => normalizeCamera(invalid));
});

test("only generated camera IDs map to ingest and same-origin playback", () => {
  assert.equal(publishRequestId(streamPath(id)), id);
  assert.equal(playbackPath(id), `/api/monitor-my-system/playback/${id}/index.m3u8`);
  for (const invalid of [id, "sen-../../admin", "sen-camera/key?value=1", "sen-12345", null]) {
    assert.equal(publishRequestId(invalid), null);
  }
});

test("permits individual HLS assets and rejects external or unrelated resources", () => {
  for (const item of ["index.m3u8", "stream_0.m3u8", "init.mp4", "seg123.ts", "seg-52.m4s"]) assert.equal(isHlsAsset(item), true);
  for (const item of ["..", "../index.m3u8", "%2e%2e", "x/y.ts", "https://test/index.m3u8", "index.m3u8?x=1", "settings.json", "test.svg"]) {
    assert.equal(isHlsAsset(item), false, item);
  }
});

test("playback is independently authenticated and media traffic has a fixed private upstream", async () => {
  const route = await readFile(new URL("../app/api/monitor-my-system/playback/[id]/[asset]/route.ts", import.meta.url), "utf8");
  const server = await readFile(new URL("../lib/monitor-my-system/server.ts", import.meta.url), "utf8");
  const sql = await readFile(new URL("../supabase/migrations/202611250001_monitor_my_system.sql", import.meta.url), "utf8");
  assert.match(route, /await monitorAdmin\(\)/);
  assert.match(server, /loopback\(base\.hostname\)/);
  assert.match(server, /redirect: "error"/);
  assert.match(server, /private, no-store/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /from public, anon, authenticated/);
  assert.match(sql, /role = 'admin' and status = 'active' and archived_at is null/);
  assert.match(sql, /insert into public\.audit_logs/);
});

test("starts a cookieless MediaMTX session and forwards only the issued session ID", () => {
  const master = new URL("http://127.0.0.1/index.m3u8");
  setHlsUpstreamQuery(master, new URLSearchParams("cookieCheck=0&key=untrusted"));
  assert.equal(master.search, "?cookieCheck=1");

  const segment = new URL("http://127.0.0.1/segment.ts");
  setHlsUpstreamQuery(segment, new URLSearchParams(`session=${id}&key=untrusted`));
  assert.equal(segment.search, `?session=${id}`);

  const invalid = new URL("http://127.0.0.1/segment.ts");
  setHlsUpstreamQuery(invalid, new URLSearchParams("session=../../admin"));
  assert.equal(invalid.search, "");
});


test("forwards Low-Latency HLS reload directives only on the media playlist", () => {
  const query = new URLSearchParams({
    session: id, _HLS_msn: "29", _HLS_part: "0", _HLS_skip: "YES",
    cookieCheck: "0", key: "ignore",
  });
  const media = new URL("http://127.0.0.1/main_stream.m3u8");
  setHlsUpstreamQuery(media, query);
  assert.deepEqual(Object.fromEntries(media.searchParams), {
    session: id, _HLS_msn: "29", _HLS_part: "0", _HLS_skip: "YES",
  });

  const master = new URL("http://127.0.0.1/index.m3u8");
  setHlsUpstreamQuery(master, query);
  assert.equal(master.search, "?cookieCheck=1");

  const part = new URL("http://127.0.0.1/test_main_part29.mp4");
  setHlsUpstreamQuery(part, query);
  assert.equal(part.search, "?session=" + id);
});

test("ignores malformed reload directives and requires a media sequence for a part", () => {
  for (const query of [
    "_HLS_msn=-1&_HLS_part=2&_HLS_skip=NO",
    "_HLS_msn=5&_HLS_msn=6&_HLS_part=2",
    "_HLS_msn=99999999999&_HLS_part=2",
    "_HLS_part=2",
  ]) {
    const media = new URL("http://127.0.0.1/main_stream.m3u8");
    setHlsUpstreamQuery(media, new URLSearchParams(query));
    assert.equal(media.search, "");
  }
  const media = new URL("http://127.0.0.1/main_stream.m3u8");
  setHlsUpstreamQuery(media, new URLSearchParams("_HLS_msn=0&_HLS_part=1.5&_HLS_skip=v2"));
  assert.equal(media.search, "?_HLS_msn=0&_HLS_skip=v2");
});
