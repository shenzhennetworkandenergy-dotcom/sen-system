"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ children, disabled, fullWidth, secondary }: {
  children: string;
  disabled?: boolean;
  fullWidth?: boolean;
  secondary?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={disabled || pending} className={`min-h-10 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${fullWidth ? "w-full" : ""} ${secondary ? "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50" : "bg-blue-700 text-white hover:bg-blue-800"}`}>
      {pending ? "Working…" : children}
    </button>
  );
}
