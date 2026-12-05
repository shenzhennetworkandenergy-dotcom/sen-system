"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { markPayrollPaidAction } from "@/app/admin/hr/payroll/payroll-actions";
import { employeeDocumentAccept } from "@/lib/hr/documents";

export function PayrollMarkPaidButton({ payrollId, employeeName, period }: {
  payrollId: string;
  employeeName: string;
  period: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return <>
    <button type="button" className="rounded-xl bg-slate-900 px-4 py-2.5 font-semibold text-white" aria-haspopup="dialog" onClick={() => setOpen(true)}>Mark paid</button>
    {open && <PaymentProofDialog dialog={dialog} title={title} payrollId={payrollId} employeeName={employeeName} period={period} onClose={() => setOpen(false)} />}
  </>;
}

function PaymentProofDialog({ dialog, title, payrollId, employeeName, period, onClose }: {
  dialog: React.RefObject<HTMLDialogElement | null>;
  title: string;
  payrollId: string;
  employeeName: string;
  period: string;
  onClose: () => void;
}) {
  const [state, send, pending] = useActionState(markPayrollPaidAction, { error: "" });
  const [files, setFiles] = useState<File[]>([]);
  const [showError, setShowError] = useState(true);

  return <dialog ref={dialog} aria-labelledby={title}
    onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}
    className="m-auto w-[min(34rem,calc(100%-2rem))] rounded-2xl border bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/60">
    <h2 id={title} className="text-lg font-bold">Upload payment proof</h2>
    <p className="mt-1 text-sm text-slate-600">{employeeName} · {period}</p>
    <form action={(form) => {
      setShowError(true);
      form.delete("payment_proofs");
      for (const file of files) form.append("payment_proofs", file);
      send(form);
    }} className="mt-4 space-y-4">
      <input type="hidden" name="payroll_id" value={payrollId} />
      <label className="block text-sm font-semibold">Transfer slip, money receipt or payment screenshot
        <input type="file" name="payment_proofs" accept={employeeDocumentAccept} multiple disabled={pending}
          className="mt-2 block w-full rounded-lg border p-2" onChange={(event) => {
            setFiles(Array.from(event.target.files ?? []));
            setShowError(false);
          }} />
      </label>
      <p className="text-xs text-slate-600">PDF, JPG, PNG or WebP. Up to 10 MB each and 50 MB total.</p>
      {files.length > 0 && <ul className="max-h-24 list-inside list-disc overflow-auto text-sm">{files.map((file, index) => <li key={index} className="break-all">{file.name}</li>)}</ul>}
      {showError && state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg border px-4 py-2 font-semibold" disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50"
          disabled={!files.length || pending}>{pending ? "Saving…" : "Mark paid"}</button>
      </div>
    </form>
  </dialog>;
}
