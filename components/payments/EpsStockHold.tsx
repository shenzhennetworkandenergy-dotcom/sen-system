"use client";

import { type ReactNode, useEffect, useState } from "react";

export function EpsStockHold({ expiresAt, initialSeconds, children }: {
  expiresAt: string;
  initialSeconds: number;
  children: ReactNode;
}) {
  const [remaining, setRemaining] = useState(initialSeconds);

  useEffect(() => {
    const deadline = Date.parse(expiresAt);
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  if (remaining === 0) {
    return (
      <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
        The 30-minute checkout window ended. Check your payment status below if you already paid.
      </p>
    );
  }

  const minutes = Math.floor(remaining / 60);
  const seconds = String(remaining % 60).padStart(2, "0");
  return (
    <>
      <p className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-950">
        Time left to pay <span role="timer" className="font-bold tabular-nums">{minutes}:{seconds}</span>.
        {" "}SEN releases unpaid stock when you cancel on EPS or when the 30-minute hold ends.
      </p>
      {children}
    </>
  );
}
