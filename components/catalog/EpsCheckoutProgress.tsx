"use client";

import { useEffect, useRef, useState } from "react";

export function EpsCheckoutProgress({ checkoutUrl }: { checkoutUrl?: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [progress, setProgress] = useState(0);
  const percent = checkoutUrl ? 100 : progress;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (checkoutUrl) {
      // Give the browser a frame to display 100% before leaving the page.
      const timer = window.setTimeout(() => window.location.assign(checkoutUrl), 150);
      return () => window.clearTimeout(timer);
    }

    // The gateway does not report partial progress. Reserve 100% for a ready URL.
    const start = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setProgress(Math.min(95, Math.floor(100 * (1 - Math.exp(-elapsed / 2400)))));
    }, 150);
    return () => window.clearInterval(timer);
  }, [checkoutUrl]);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="eps-progress-heading"
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-xl backdrop:bg-slate-950/45 sm:p-7"
    >
      <h2 id="eps-progress-heading" className="text-lg font-semibold">EPS পেমেন্ট পেজ খুলছে…</h2>
      <div
        role="progressbar"
        aria-labelledby="eps-progress-heading"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-4 h-4 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className="h-full rounded-full bg-emerald-600 bg-[repeating-linear-gradient(135deg,transparent_0,transparent_8px,rgba(255,255,255,.18)_8px,rgba(255,255,255,.18)_16px)] transition-[width] duration-150 motion-reduce:transition-none"
          style={{ width: percent + "%" }}
        />
      </div>
      <p aria-hidden="true" className="mt-2 text-sm font-semibold tabular-nums text-slate-700">
        {percent}% সম্পন্ন
      </p>
    </dialog>
  );
}
