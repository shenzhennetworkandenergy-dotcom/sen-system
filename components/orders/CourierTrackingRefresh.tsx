"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function CourierTrackingRefresh({ active = true, paymentPending = false }: { active?: boolean; paymentPending?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active && !paymentPending) return;
    let stream: EventSource | undefined;
    let queued: number | undefined;
    function refresh() {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(queued);
      queued = window.setTimeout(() => router.refresh(), 250);
    }
    function connect() {
      stream?.close();
      if (!active || document.visibilityState !== "visible" || !("EventSource" in window)) return;
      stream = new EventSource("/api/account/courier-updates");
      stream.onmessage = refresh;
    }
    function visible() { connect(); refresh(); }
    connect();
    const timer = window.setInterval(refresh, paymentPending ? 15_000 : 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stream?.close();
      window.clearTimeout(queued);
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [active, paymentPending, router]);
  return null;
}
