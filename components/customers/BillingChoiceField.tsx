import type { BillingChoice } from "@/lib/customers/billing";

export function BillingChoiceField({ choice, onChange }: { choice?: BillingChoice; onChange?: (personal: boolean) => void }) {
  if (!choice) return null;
  return <label className="block text-sm font-semibold">
    Bill this purchase to
    <select name="billing_identity" defaultValue="primary" onChange={event => onChange?.(event.target.value === "personal")} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-950">
      <option value="primary">Company · {choice.company}</option>
      <option value="personal">Personal · {choice.personal}</option>
    </select>
  </label>;
}
