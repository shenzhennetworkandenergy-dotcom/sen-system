"use client";

import { startTransition, useActionState, useRef, useState, type Ref } from "react";
import { recordPaymentAction, type RecordPaymentState } from "@/app/admin/sales/actions";
import { SalePaymentMethodFields } from "./SalePaymentMethodFields";
import { PaymentCashbookDialog } from "./PaymentCashbookDialog";

export function SalePaymentForm({ saleId, operationId, paymentDate, outstanding, fieldClass }: {
  saleId: string;
  operationId: string;
  paymentDate: string;
  outstanding: number;
  fieldClass: string;
}) {
  const [result, submit, pending] = useActionState(recordPaymentAction.bind(null, saleId), { operationId });
  const [resolved, setResolved] = useState<RecordPaymentState | null>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const cashbookClosed = resolved === result;

  return (
    <>
      {result.recorded ? <p role="status" className="mt-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
        Payment recorded and posted to Accounting.
      </p> : null}
      {cashbookClosed ? <p role="status" className="mt-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
        Cashbook for {result.blockingDate} closed. Review the saved details below and select Record payment.
      </p> : null}
      {result.error && !cashbookClosed ? (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <p role="alert">{result.error}</p>
          {result.blockingDate && (result.canReviewCashbook ? (
            <PaymentCashbookDialog blockingDate={result.blockingDate} onClosed={() => {
              setResolved(result);
              requestAnimationFrame(() => submitButton.current?.focus());
            }} />
          ) : <p className="mt-1">Cashbook day {result.blockingDate}. Contact an administrator for help closing this day.</p>)}
        </div>
      ) : null}
      <PaymentFields key={result.operationId} submit={submit} pending={pending} operationId={result.operationId} paymentDate={paymentDate}
        outstanding={outstanding} fieldClass={fieldClass} submitButton={submitButton} />
    </>
  );
}

function PaymentFields({ submit, pending, operationId, paymentDate, outstanding, fieldClass, submitButton }: {
  submit: (form: FormData) => void;
  pending: boolean;
  operationId: string;
  paymentDate: string;
  outstanding: number;
  fieldClass: string;
  submitButton: Ref<HTMLButtonElement>;
}) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(paymentDate);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  return (
    <form action={submit} onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      // Keep the receiving-method selects intact when the server returns an error.
      const form = new FormData(event.currentTarget);
      startTransition(() => submit(form));
    }} aria-label="Record sale payment" className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <input type="hidden" name="operation_id" value={operationId} />
      <input name="amount" aria-label="Payment amount" type="number" min=".01" step=".01" max={outstanding || undefined} placeholder="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} required className={fieldClass} />
      <input name="payment_date" aria-label="Payment date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required className={fieldClass} />
      <SalePaymentMethodFields fieldClass={fieldClass} />
      <input name="reference_number" aria-label="Payment reference" placeholder="Reference" value={reference} onChange={(event) => setReference(event.target.value)} className={fieldClass} />
      <input name="internal_note" aria-label="Internal note" placeholder="Internal note" value={note} onChange={(event) => setNote(event.target.value)} className={fieldClass} />
      <button ref={submitButton} type="submit" disabled={pending}
        className="rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white disabled:cursor-wait disabled:opacity-60">
        {pending ? "Recording payment…" : "Record payment"}
      </button>
    </form>
  );
}
