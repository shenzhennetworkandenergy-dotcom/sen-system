"use client";

import { useId, useRef } from "react";
import { requestLateReviewAction } from "@/app/employee/hr/actions";

export function AttendanceLateReview({ workDate, review }: { workDate: string; review?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  if (review === "pending") return <span className="mt-2 text-xs font-semibold">Review pending</span>;
  return <>
    <button type="button" onClick={() => dialog.current?.showModal()}
      aria-haspopup="dialog" aria-label={"Request late review for " + workDate}
      className="mt-2 rounded-md border border-amber-900/20 bg-white px-2 py-1 text-left text-xs font-semibold text-amber-950">
      {review === "rejected" ? "Request review again" : "Request late review"}
    </button>
    <dialog ref={dialog} aria-labelledby={title}
      className="m-auto w-[min(90vw,28rem)] rounded-2xl border bg-white p-5 text-slate-950 shadow-xl backdrop:bg-slate-950/60">
      <h3 id={title} className="text-lg font-bold">Request late review</h3>
      <p className="mt-1 text-sm text-slate-700">{workDate}</p>
      <form action={requestLateReviewAction} className="mt-4 space-y-3">
        <input type="hidden" name="work_date" value={workDate} />
        <label className="block text-sm font-semibold">Reason
          <textarea name="reason" required minLength={3} maxLength={1000} rows={4}
            placeholder="Explain why the late attendance should be reviewed."
            className="mt-1 block w-full rounded-lg border border-slate-300 p-2" />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border px-3 py-2">Cancel</button>
          <button className="rounded-lg bg-[var(--primary)] px-3 py-2 font-semibold text-[var(--primary-foreground)]">Send for review</button>
        </div>
      </form>
    </dialog>
  </>;
}
