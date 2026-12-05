"use client";

import { useActionState, useState } from "react";
import { registerCamera } from "@/app/admin/monitor-my-system/actions";
import { cameraTypes, type CameraType, type RegistrationState } from "@/lib/monitor-my-system/cameras";
import { routes } from "@/lib/constants/routes";

const field = "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-950 focus-visible:outline-2 focus-visible:outline-blue-700";

export function AddCameraForm({ available }: { available: boolean }) {
  const [state, action, pending] = useActionState(registerCamera, {} as RegistrationState);
  const [type, setType] = useState<CameraType>("ip");
  const [copied, setCopied] = useState<string | null>(null);
  const pairing = state.pairing;
  const pairingLink = pairing ? `${routes.adminMonitorMySystem}?camera=${pairing.cameraId}` : null;

  async function copy() {
    if (!pairing) return;
    try {
      await navigator.clipboard.writeText(pairing.destination);
      setCopied("Copied");
    } catch {
      setCopied("Select the address and copy it manually.");
    }
  }

  return <section id="add-camera" className="scroll-mt-8 rounded-2xl border border-slate-200 bg-white p-5">
    <h2 className="text-lg font-bold text-slate-950">Add camera</h2>
    <p className="mt-1 text-sm text-slate-600">Name the feed and choose the section where it belongs.</p>

    <form action={action} className="mt-4 space-y-4">
      <label className="block text-sm font-semibold">Camera name
        <input className={field} name="name" required minLength={2} maxLength={80} placeholder="e.g. Loading bay" />
      </label>
      <label className="block text-sm font-semibold">Section or site
        <input className={field} name="section" required minLength={2} maxLength={60} placeholder="e.g. Warehouse" />
      </label>
      <label className="block text-sm font-semibold">Camera type
        <select className={field} name="source_type" value={type} onChange={event => setType(event.target.value as CameraType)}>
          {Object.entries(cameraTypes).map(([key, option]) => <option key={key} value={key}>{option.label}</option>)}
        </select>
      </label>
      <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">{cameraTypes[type].connection}</p>
      {!available ? <p className="text-sm text-amber-900" role="status">Set up the video service to register a camera.</p> : null}
      {state.error ? <p className="text-sm font-semibold text-rose-800" role="alert">{state.error}</p> : null}
      <button disabled={pending || !available} className="w-full rounded-lg bg-blue-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50">
        {pending ? "Registering…" : "Register camera"}
      </button>
    </form>

    {pairing && pairingLink ? <div key={pairing.cameraId} className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4" role="status">
      <p className="font-semibold text-emerald-950">Camera registered</p>
      <p className="mt-1 text-sm text-emerald-950">Copy the private publish address now. Enter it in the camera or relay’s push settings.</p>
      <label className="mt-3 block text-xs font-semibold text-emerald-950">Private publish address
        <input className={field} readOnly value={pairing.destination} onFocus={event => event.target.select()} spellCheck={false} />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
        <button type="button" onClick={copy} className="rounded-md border border-emerald-700 px-3 py-1.5 text-emerald-950">Copy address</button>
        <a href={pairingLink} className="text-blue-900 underline">Open camera</a>
        {copied ? <span>{copied}</span> : null}
      </div>
    </div> : null}
  </section>;
}
