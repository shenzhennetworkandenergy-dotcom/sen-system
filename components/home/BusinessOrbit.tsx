"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createEarthRenderer } from "./earth-renderer";
import { orbitPosition } from "./business-orbit-position";

export type OrbitCategory = { id: string; name: string; image?: string; icon?: string | null; href: string; color: string };

export function BusinessOrbit({ categories, texture, bengali, chinese = false }: {
  categories: OrbitCategory[];
  texture: string;
  bengali: boolean;
  chinese?: boolean;
}) {
  const [paused, setPaused] = useState(false);
  const scene = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frameState = useRef({ elapsed: 0, paused: false });

  useEffect(() => { frameState.current.paused = paused; }, [paused]);
  useEffect(() => {
    const area = scene.current;
    const surface = canvas.current;
    if (!area || !surface) return;
    const nodes = Array.from(area.querySelectorAll<HTMLElement>("[data-planet]"));
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const compact = window.matchMedia("(max-width: 850px)");
    const asset = new window.Image();
    let view: ReturnType<typeof createEarthRenderer> = null;
    let visible = true;
    let handle = 0;
    let previous = 0;
    let lost = false;
    function draw(timestamp: number) {
      if (previous && timestamp - previous < 30 && !motion.matches) { handle = requestAnimationFrame(draw); return; }
      const dt = previous ? Math.min(timestamp - previous, 80) : 0;
      previous = timestamp;
      if (!motion.matches && !frameState.current.paused && !area?.matches(":hover, :focus-within")) {
        frameState.current.elapsed += dt;
      }
      const time = motion.matches ? 0 : frameState.current.elapsed;
      view?.draw(time / 80000);
      if (!compact.matches) {
        nodes.forEach((node, index) => {
          const pos = orbitPosition(index, nodes.length, time / 62000);
          node.style.left = pos.left + "%";
          node.style.top = pos.top + "%";
          node.style.setProperty("--planet-scale", String(pos.scale));
          node.style.zIndex = String(pos.z);
        });
      }
      if (visible && !motion.matches && !document.hidden) handle = requestAnimationFrame(draw);
    }
    const start = () => {
      cancelAnimationFrame(handle);
      previous = 0;
      if (visible && !document.hidden) handle = requestAnimationFrame(draw);
    };
    asset.onload = () => {
      try { if (!lost) view = createEarthRenderer(surface, asset); } catch { view = null; }
      if (view) surface.dataset.ready = "true";
      start();
    };
    const lose = () => {
      lost = true;
      view = null;
      delete surface.dataset.ready;
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; start(); });
    const resize = new ResizeObserver(start);
    observer.observe(area);
    resize.observe(surface);
    surface.addEventListener("webglcontextlost", lose);
    document.addEventListener("visibilitychange", start);
    motion.addEventListener("change", start);
    compact.addEventListener("change", start);
    asset.src = texture;
    start();
    return () => {
      cancelAnimationFrame(handle);
      observer.disconnect();
      resize.disconnect();
      asset.onload = null;
      surface.removeEventListener("webglcontextlost", lose);
      document.removeEventListener("visibilitychange", start);
      motion.removeEventListener("change", start);
      compact.removeEventListener("change", start);
      view?.dispose();
      delete surface.dataset.ready;
    };
  }, [texture, categories.length]);

  return (
    <div className="business-orbit" id="categories">
      <div className="business-orbit-scene" ref={scene} role="group" aria-label={chinese ? "业务类别" : bengali ? "কক্ষপথে ব্যবসার ক্যাটাগরি" : "Business categories in orbit"}>
        <div className="business-orbit-ring" aria-hidden="true" />
        <div className="business-orbit-globe" aria-hidden="true">
          <div className="business-orbit-earth-fallback" style={{ backgroundImage: `url("${texture}")` }} />
          <canvas ref={canvas} className="business-orbit-earth" />
        </div>
        <div className="business-orbit-ring business-orbit-front" aria-hidden="true" />
        {categories.map((category, index) => {
          const position = orbitPosition(index, categories.length, 0);
          return (
            <a key={category.id} href={category.href} className="business-planet" data-planet
              style={{ "--planet-scale": position.scale, "--planet-color": category.color, left: position.left + "%", top: position.top + "%", zIndex: position.z } as CSSProperties}>
              {category.image ?
                // Normal image keeps signed catalogue assets and administrator previews on their existing URLs.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={category.image} alt="" width={320} height={320} decoding="async" /> :
                <span className="business-planet-icon" aria-hidden="true">{category.icon ?? "◆"}</span>}
              <span className="business-planet-label">{category.name}</span>
            </a>
          );
        })}
      </div>
      <button className="business-orbit-pause" type="button" aria-pressed={paused} onClick={() => setPaused(!paused)}>
        {chinese ? (paused ? "继续旋转" : "暂停旋转") : paused ? (bengali ? "অ্যানিমেশন চালু করুন" : "Resume motion") : (bengali ? "অ্যানিমেশন থামান" : "Pause motion")}
      </button>
    </div>
  );
}
