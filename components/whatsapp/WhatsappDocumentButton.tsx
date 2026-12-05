"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { WhatsappDocument } from "@/lib/whatsapp/document-link";
import styles from "./company-whatsapp.module.css";

type Preview = {
  recipient: string;
  name: string;
  reference: string;
  draft: boolean;
  token: string;
  windowOpen: boolean;
  requestId: string;
};

const sendLabels: Record<WhatsappDocument["kind"], string> = {
  quotation: "Send quotation to WhatsApp",
  invoice: "Send sales invoice to WhatsApp",
  draft_invoice: "Send draft invoice to WhatsApp",
  delivery_challan: "Send delivery challan to WhatsApp",
  money_receipt: "Send money receipt to WhatsApp",
  payroll_voucher: "Send Payroll Voucher to WhatsApp",
};

export function WhatsappDocumentButton({ document }: { document: WhatsappDocument }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const previewRequest = useRef<AbortController | null>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [status, setStatus] = useState<{ accepted?: boolean; error?: string; uncertain?: boolean }>({});
  const action = sendLabels[document.kind];
  const recipientLabel = document.kind === "payroll_voucher" ? "Employee" : "Customer";

  useEffect(() => {
    if (!open) return;
    const launcher = trigger.current;
    dialog.current?.showModal();
    return () => { previewRequest.current?.abort(); launcher?.focus(); };
  }, [open]);

  async function openPreview() {
    setOpen(true);
    if (status.accepted || status.uncertain) return;
    setPreview(null);
    setStatus({});
    const controller = new AbortController();
    previewRequest.current?.abort();
    previewRequest.current = controller;
    try {
      const response = await fetch("/api/admin/whatsapp/document", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ mode: "prepare", document }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load this document.");
      if (!controller.signal.aborted) setPreview(data as Preview);
    } catch (error) {
      if (!controller.signal.aborted) setStatus({ error: (error as Error).message });
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !preview?.windowOpen || status.accepted || status.uncertain) return;
    submitting.current = true;
    setSending(true);
    setStatus({});
    try {
      const response = await fetch("/api/admin/whatsapp/document", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "send", document, requestId: preview.requestId, recipient: preview.recipient, token: preview.token }),
      });
      const data = await response.json();
      if (data.code === "window") setPreview({ ...preview, windowOpen: false });
      setStatus(response.ok && data.accepted
        ? { accepted: true }
        : { error: data.error || "Could not confirm sending.", uncertain: !data.code || data.code === "unknown" });
    } catch {
      setStatus({ error: "The connection was interrupted. Check WhatsApp before sending again.", uncertain: true });
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  return <>
    <button ref={trigger} type="button" className={styles.launcher + " " + styles.inlineLauncher}
      onClick={openPreview} aria-haspopup="dialog">{action}</button>
    {open && <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}
      onCancel={(event) => { if (submitting.current) event.preventDefault(); }}
      onClose={() => setOpen(false)}>
      <div className={styles.heading}>
        <h2 id={titleId}>{action}</h2>
        <button type="button" className={styles.close} onClick={() => dialog.current?.close()} disabled={sending} aria-label="Close WhatsApp">×</button>
      </div>
      <form className={styles.form} onSubmit={send}>
        {!preview && !status.error && <p role="status">Checking the document and {recipientLabel.toLowerCase()}…</p>}
        {preview && <>
          <div className={styles.fields}><label>{recipientLabel} WhatsApp number
            <input type="tel" value={"+" + preview.recipient} readOnly />
          </label></div>
          <p>{preview.name}</p>
          <div className={styles.preview}>
            <b>PDF attachment</b>
            <p>{preview.draft ? "Draft · " : ""}{preview.reference}</p>
          </div>
          {!preview.windowOpen && !status.error && <p className={styles.note}>Ask the {recipientLabel.toLowerCase()} to message SEN on WhatsApp to reopen the 24-hour reply window.</p>}
        </>}
        {status.error && <p className={styles.error} role="alert">{status.error}</p>}
        {status.accepted && <p className={styles.success} role="status">PDF accepted by WhatsApp.</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => dialog.current?.close()} disabled={sending}>Close</button>
          <button type="submit" className={styles.primary}
            disabled={!preview?.windowOpen || sending || status.accepted || status.uncertain}>{sending ? "Sending PDF…" : "Send PDF"}</button>
        </div>
      </form>
    </dialog>}
  </>;
}
