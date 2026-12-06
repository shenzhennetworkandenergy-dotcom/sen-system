"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { recordSelfAttendanceAction } from "@/app/employee/hr/actions";
import { getAttendanceClockPresentation } from "@/components/hr/attendance-clock-presentation";
import type { SelfAttendanceState } from "@/lib/hr/self-attendance";

type Props = {
  state: SelfAttendanceState;
  canCheckIn: boolean;
  canCheckOut: boolean;
  checkIn: string | null;
  checkOut: string | null;
  recordedTimezone: string | null;
};

function ClockButton({ label, event, ready }: { label: string; event: string; ready: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" name="event_type" value={event} disabled={!ready || pending}
    className="min-h-10 rounded-lg bg-[var(--primary)] px-4 font-semibold text-[var(--primary-foreground)] disabled:opacity-50">
    {pending ? "Recording…" : label}
  </button>;
}

export function AttendanceClockControls({ state, canCheckIn, canCheckOut, checkIn, checkOut, recordedTimezone }: Props) {
  const [timezone, setTimezone] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka"),0);
    return () => window.clearTimeout(timer);
  }, []);
  const recordedTime = (value: string | null) => value && recordedTimezone
    ? new Intl.DateTimeFormat("en-BD", { timeStyle: "short", timeZone: recordedTimezone }).format(new Date(value))
    : null;
  const info = getAttendanceClockPresentation(state, recordedTime(checkIn), recordedTime(checkOut));
  const allowed = info.actionValue === "check_in" ? canCheckIn : canCheckOut;
  return <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-[var(--surface)] p-4" aria-label="Today's attendance">
    <div>
      <h2 className="font-bold">Today&apos;s attendance</h2>
      <p aria-live="polite" className="text-sm text-[var(--muted-text)]">{info.statusLabel} · {info.statusDetail}</p>
    </div>
    {info.actionLabel && info.actionValue && allowed && <form action={recordSelfAttendanceAction}>
      <input type="hidden" name="timezone" value={timezone} />
      <input type="hidden" name="return_to" value="/employee/hr/attendance" />
      <ClockButton label={info.actionLabel} event={info.actionValue} ready={Boolean(timezone)} />
    </form>}
  </section>;
}
