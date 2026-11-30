"use client";

import { useFormStatus } from "react-dom";

import { ConfirmSubmitButton } from "@/components/ui/ConfirmSubmitButton";

export function SavedCheckoutActions({ orderNumber }: { orderNumber: string }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button name="mode" value="edit" disabled={pending} className="min-h-11 rounded-lg border bg-white px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">
        Edit items in cart
      </button>
      <ConfirmSubmitButton
        name="mode"
        value="remove"
        disabled={pending}
        confirmation={`Delete pending checkout ${orderNumber}? It will be removed from your cart. SEN releases unpaid stock when EPS confirms cancellation or the 30-minute hold ends.`}
        className="min-h-11 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-800 disabled:opacity-50"
      >
        Delete checkout
      </ConfirmSubmitButton>
    </>
  );
}
