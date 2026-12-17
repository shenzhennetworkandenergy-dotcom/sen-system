"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

export function GenerateParcelButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} aria-busy={pending}
    className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">
    {pending ? "Booking…" : "Generate Steadfast Parcel"}
  </button>;
}

export function CopyParcelCode({ code }: { code: string }) {
  const [status, setStatus] = useState("");
  return <div className="flex flex-wrap items-center gap-2">
    <code className="select-all break-all font-mono text-base font-bold">{code}</code>
    <button type="button" className="rounded-md border border-blue-200 bg-white px-3 py-1 text-sm font-semibold text-blue-800"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          setStatus("Copied");
        } catch {
          setStatus("Select the code to copy it manually.");
        }
      }}>Copy code</button>
    <span role="status" className="text-sm">{status}</span>
  </div>;
}
