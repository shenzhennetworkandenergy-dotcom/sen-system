"use client";

import { useId, useRef, useState, useTransition } from "react";
import { closePaymentCashbookDayAction, loadPaymentCashbookDayAction } from "@/app/admin/accounting/actions";
import { CashbookStatement } from "@/components/accounting/CashbookStatement";

type Statement = NonNullable<Awaited<ReturnType<typeof loadPaymentCashbookDayAction>>["statement"]>;
type DayReview = {
  date: string;
  statement?: Statement;
  error?: string;
  earlierDate?: string | null;
};

export function PaymentCashbookDialog({ blockingDate, onClosed }: { blockingDate: string; onClosed: () => void }) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [review, setReview] = useState<DayReview>({ date: blockingDate });
  const [pending, startTransition] = useTransition();

  async function reviewDay(date: string) {
    setReview({ date });
    const result = await loadPaymentCashbookDayAction(date);
    if (result.closed && date === blockingDate) {
      dialog.current?.close();
      onClosed();
    } else if (result.closed) {
      await reviewDay(blockingDate);
    } else {
      setReview({ date, statement: result.statement, error: result.error });
    }
  }

  function openDay(date: string) {
    startTransition(async () => {
      try {
        await reviewDay(date);
      } catch {
        setReview({ date, error: "Unable to load your cashbook. Please try again." });
      }
    });
  }

  function closeDay() {
    startTransition(async () => {
      try {
        const result = await closePaymentCashbookDayAction(review.date);
        if (!result.closed) {
          setReview({ ...review, error: result.error, earlierDate: result.earlierDate });
        } else if (review.date === blockingDate) {
          dialog.current?.close();
          onClosed();
        } else {
          await reviewDay(blockingDate);
        }
      } catch {
        setReview((current) => ({ ...current, error: "Unable to confirm the cashbook status. Please try again." }));
      }
    });
  }

  return (
    <>
      <button type="button" className="mt-1 font-semibold underline underline-offset-2" onClick={() => {
        dialog.current?.showModal();
        openDay(blockingDate);
      }}>
        Review and close cashbook for {blockingDate}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} onCancel={(event) => { if (pending) event.preventDefault(); }}
        className="m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-3xl rounded-xl border border-slate-300 bg-white p-0 text-slate-950 shadow-xl backdrop:bg-slate-950/60">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <h3 id={titleId} className="text-base font-bold">Close personal cashbook · {review.date}</h3>
          <button type="button" onClick={() => dialog.current?.close()} disabled={pending}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Back to payment</button>
        </header>
        <div className="space-y-3 p-4">
          {review.error ? <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
            <p role="alert">{review.error}</p>
            {review.earlierDate ? <button type="button" disabled={pending} onClick={() => { if (review.earlierDate) openDay(review.earlierDate); }}
              className="mt-1 font-semibold underline">Review cashbook for {review.earlierDate}</button> : null}
          </div> : null}
          {review.statement ? (
            <>
              <CashbookStatement selectedDate={review.date} {...review.statement} />
              <div className="flex flex-wrap items-center justify-end gap-3">
                <p className="mr-auto text-sm text-slate-600">Closing saves the day’s balance and submits it for audit.</p>
                <button type="button" onClick={closeDay} disabled={pending || Boolean(review.earlierDate)}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {pending ? "Closing…" : "Close cashbook day"}
                </button>
              </div>
            </>
          ) : pending ? <p role="status">Loading this cashbook day…</p>
            : <button type="button" onClick={() => openDay(review.date)} className="font-semibold underline">Reload cashbook</button>}
        </div>
      </dialog>
    </>
  );
}
