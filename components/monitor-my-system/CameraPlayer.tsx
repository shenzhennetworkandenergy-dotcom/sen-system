"use client";

import { useEffect, useRef, useState } from "react";
import { playbackPath } from "@/lib/monitor-my-system/cameras";

export function CameraPlayer({ cameraId, name }: { cameraId: string; name: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    let closed = false;
    let destroy = () => {};
    const fail = () => { if (!closed) setFailed(true); };
    const url = playbackPath(cameraId);
    player.addEventListener("error", fail);

    if (player.canPlayType("application/vnd.apple.mpegurl")) {
      player.src = url;
    } else {
      void import("hls.js").then(({ default: Hls }) => {
        if (closed) return;
        if (!Hls.isSupported()) return fail();
        const hls = new Hls({
          enableWorker: true,
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: 4,
          maxLiveSyncPlaybackRate: 1.2,
          liveSyncOnStallIncrease: 0.25,
        });
        destroy = () => hls.destroy();
        hls.on(Hls.Events.ERROR, (_type, error) => { if (error.fatal) fail(); });
        hls.loadSource(url);
        hls.attachMedia(player);
      }).catch(fail);
    }

    return () => {
      closed = true;
      destroy();
      player.removeEventListener("error", fail);
      player.removeAttribute("src");
      player.load();
    };
  }, [cameraId, attempt]);

  return <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950">
    <video ref={video} aria-label={`Live feed for ${name}`} autoPlay muted controls playsInline className="h-full w-full" />
    {failed ? <div className="absolute inset-0 grid place-content-center gap-3 bg-slate-950/95 p-4 text-center text-white" role="status">
      <p className="text-sm">The live stream could not be loaded.</p>
      <button type="button" className="justify-self-center rounded-lg border border-white/50 px-4 py-2 text-sm font-semibold" onClick={() => { setFailed(false); setAttempt(count => count + 1); }}>Retry video</button>
    </div> : null}
  </div>;
}
