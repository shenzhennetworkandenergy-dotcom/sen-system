"use client";

import { useRef } from "react";
import { useFormStatus } from "react-dom";
import type { ReturnLine } from "@/lib/sales/returns";

const field = "rounded-lg border bg-[var(--surface)] px-3 py-2";

export function ReturnSubmitButton({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="rounded-xl bg-[var(--primary)] px-4 py-2.5 font-bold text-[var(--primary-foreground)] disabled:opacity-60">
      {pending ? "Saving…" : children}
    </button>
  );
}

export function ReceiveReturnForm({ lines, invoiceId, operationId, action }: {
  lines: ReturnLine[];
  invoiceId: string;
  operationId: string;
  action: (data: FormData) => Promise<void>;
}) {
  const form = useRef<HTMLFormElement>(null);
  function setSelection(select: boolean) {
    for (const line of lines) {
      const quantity = form.current?.elements.namedItem(`quantity:${line.order_item_id}`);
      const serials = form.current?.querySelectorAll<HTMLInputElement>(`input[name="serial:${line.order_item_id}"]`);
      const total = select && (!line.serial_required || line.serials.length === line.available_quantity)
        ? line.available_quantity : 0;
      if (quantity instanceof HTMLInputElement) quantity.value = String(total);
      serials?.forEach((serial) => { serial.checked = total > 0; });
    }
  }

  return (
    <form ref={form} action={action} className="mt-4 space-y-4">
      <input type="hidden" name="invoice_id" value={invoiceId} />
      <input type="hidden" name="operation_id" value={operationId} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setSelection(true)} className="rounded-lg bg-blue-100 px-3 py-2 text-sm font-bold text-blue-900">Select all remaining</button>
        <button type="button" onClick={() => setSelection(false)} className="rounded-lg border px-3 py-2 text-sm font-semibold">Clear selection</button>
      </div>
      {lines.map((line) => (
        <fieldset key={line.order_item_id} className="rounded-xl border p-3">
          <legend className="px-1 font-semibold">{line.product_name}</legend>
          <input type="hidden" name="line_id" value={line.order_item_id} />
          <p className="text-sm text-[var(--muted-text)]">{[line.sku, `${line.available_quantity} eligible to return`].filter(Boolean).join(" · ")}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">
              Return quantity
              <input type="number" min="0" max={line.available_quantity} step={line.serial_required ? "1" : "0.0001"}
                name={`quantity:${line.order_item_id}`} defaultValue="0" readOnly={line.serial_required} className={field} />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Stock condition
              <select name={`disposition:${line.order_item_id}`} className={field}>
                <option value="sellable">Sellable · available stock</option>
                <option value="inspection">Needs inspection · hold stock</option>
              </select>
            </label>
          </div>
          {line.serial_required && (
            <fieldset className="mt-3">
              <legend className="text-sm font-semibold">Original SEN serials received</legend>
              {line.serials.length > line.available_quantity && <p className="text-sm text-[var(--muted-text)]">Select the serials physically received for this return.</p>}
              <div className="mt-1.5 flex max-h-60 flex-wrap gap-2 overflow-y-auto">
                {line.serials.map((serial) => (
                  <label key={serial.id} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
                    <input type="checkbox" name={`serial:${line.order_item_id}`} value={serial.id} onChange={(event) => {
                      const name = event.currentTarget.name;
                      const quantity = form.current?.elements.namedItem(`quantity:${line.order_item_id}`);
                      const selected = form.current?.querySelectorAll(`input[name="${name}"]:checked`).length ?? 0;
                      if (selected > line.available_quantity) {
                        event.currentTarget.checked = false;
                      } else if (quantity instanceof HTMLInputElement) {
                        quantity.value = String(selected);
                      }
                    }} />
                    {serial.number}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </fieldset>
      ))}
      <label className="grid gap-1 text-sm font-semibold">Return reason
        <textarea name="reason" required minLength={3} maxLength={500} rows={2} className={field} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="received" value="yes" required />
        I physically received the selected products and verified their condition.
      </label>
      <ReturnSubmitButton>Receive return & update stock</ReturnSubmitButton>
    </form>
  );
}
