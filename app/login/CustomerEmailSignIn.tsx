"use client";

import { useActionState, useState } from "react";
import { customerPinPattern } from "@/lib/auth/customer-pin-format";
import { portalLabels } from "@/lib/auth/portals";
import type { AccountRole } from "@/lib/constants/routes";
import { signInStaffFromEmail, signInWithCustomerPin, startEmailSignIn, startOrderSignIn, verifyCustomerEmailCode } from "./customer-email-actions";

const fieldClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-950";
const buttonClass = "mt-4 w-full rounded-xl bg-[#1e375b] px-4 py-3 font-semibold text-white disabled:opacity-60";

function PinForm({ email, next }: { email: string; next: string | null }) {
  const [error, signIn, busy] = useActionState(signInWithCustomerPin.bind(null, next), "");
  const [username, setUsername] = useState(email);
  return <form action={signIn}>
    <label htmlFor="pin-email" className="text-sm font-semibold">Email username</label>
    <input id="pin-email" name="email" type="email" autoComplete="username" required maxLength={254}
      className={fieldClass} value={username} onChange={event => setUsername(event.target.value)}
      placeholder="you@example.com" disabled={busy} />
    <label htmlFor="customer-pin" className="mt-4 block text-sm font-semibold">Customer PIN</label>
    <input id="customer-pin" name="pin" type="password" autoComplete="current-password" inputMode="numeric"
      minLength={4} maxLength={6} pattern={customerPinPattern} required aria-describedby="pin-help"
      className={fieldClass} disabled={busy} />
    <p id="pin-help" className="mt-2 text-sm text-slate-600">Enter the four-digit PIN from SEN. If you have an older five- or six-digit PIN, enter it in full.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    <button className={buttonClass} disabled={busy}>{busy ? "Signing in…" : "Sign in with PIN"}</button>
  </form>;
}

function CodeForm({ email, next, busy }: { email: string; next: string | null; busy: boolean }) {
  const [error, verify, verifying] = useActionState(verifyCustomerEmailCode.bind(null, next), "");
  return <form action={verify}>
    <p className="mb-4 text-sm text-slate-600" role="status">We sent a four-digit code to <strong>{email}</strong>.</p>
    <label htmlFor="sign-in-code" className="text-sm font-semibold">Four-digit email code</label>
    <input id="sign-in-code" name="code" inputMode="numeric" autoComplete="one-time-code"
      spellCheck={false} maxLength={4} pattern="[0-9]{4}" required
      className={`${fieldClass} font-mono tracking-[0.25em]`}
      disabled={verifying || busy}
      onChange={(event) => {
        const input = event.currentTarget;
        input.value = input.value.replace(/[^0-9]/g, "");
        if (/^[0-9]{4}$/.test(input.value)) input.form?.requestSubmit();
      }} />
    {error ? <p className="mt-3 text-sm text-red-700" role="alert">{error}</p> : null}
    <button className={buttonClass} disabled={verifying || busy}>{verifying ? "Signing in…" : "Sign in"}</button>
  </form>;
}

export function OrderEmailSignIn({ next }: { next: string }) {
  const [state, send, busy] = useActionState(startOrderSignIn.bind(null, next), {});
  return <main className="mx-auto max-w-md px-6 py-16">
    <p className="text-sm font-bold text-emerald-700">SEN · Order link</p>
    <h1 className="mt-2 text-3xl font-bold">Open your cart</h1>
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-sm">
      {state.sentAt
        ? <CodeForm key={state.sentAt} email="your registered email address" next={next} busy={busy} />
        : <p className="text-sm text-slate-600">To review this order, verify the email registered to the SEN account for this cart.</p>}
      <form action={send}>
        <button className={state.sentAt ? "mt-4 text-sm underline" : buttonClass} disabled={busy}>
          {busy ? "Sending…" : state.sentAt ? "Resend code" : "Send email code"}
        </button>
      </form>
      {state.error && <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p>}
    </div>
  </main>;
}

function StaffForm({ email, portals, next }: { email: string; portals: readonly AccountRole[]; next: string | null }) {
  const [error, signIn, signingIn] = useActionState(signInStaffFromEmail.bind(null, email, next), "");
  return <form action={signIn}>
    <label htmlFor="staff-email" className="text-sm font-semibold">Email</label>
    <input id="staff-email" className={fieldClass} name="username" type="email" autoComplete="username" value={email} readOnly />
    <fieldset className="mt-4" disabled={signingIn}>
      <legend className="text-sm font-semibold">Sign in as</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {portals.map((portal) => <label key={portal}
          className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
          <input name="portal" type="radio" value={portal} required className="accent-blue-700" />
          {portalLabels[portal]}
        </label>)}
      </div>
    </fieldset>
    <label htmlFor="staff-password" className="mt-4 block text-sm font-semibold">Password</label>
    <input id="staff-password" className={fieldClass} name="password" type="password" autoComplete="current-password" required disabled={signingIn} />
    {error ? <p className="mt-3 text-sm text-red-700" role="alert">{error}</p> : null}
    <button className={buttonClass} disabled={signingIn}>{signingIn ? "Signing in…" : "Sign in"}</button>
  </form>;
}

export function CustomerEmailSignIn({ next, loginHref, pinEnabled, startWithPin }: {
  next: string | null; loginHref: string; pinEnabled: boolean; startWithPin: boolean;
}) {
  const [usePin, setUsePin] = useState(pinEnabled && startWithPin);
  const [email, setEmail] = useState("");
  const [state, send, sending] = useActionState(startEmailSignIn, {});
  return <main className="mx-auto max-w-md px-6 py-16">
    <h1 className="mb-6 text-3xl font-bold">{usePin ? "Customer PIN sign-in" : "Sign in"}</h1>
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      {usePin ? <>
        <PinForm email={state.email ?? email} next={next} />
        <button type="button" className="mt-4 block w-full text-center text-sm font-semibold text-blue-800 underline" onClick={() => setUsePin(false)}>
          {state.email ? "Return to email code" : "Use email code or staff login"}
        </button>
      </> : state.email && state.portals ? <>
        <StaffForm email={state.email} portals={state.portals} next={next} />
        <a href={loginHref} className="mt-4 inline-block text-sm underline">Change email</a>
      </> : state.email ? <>
        <CodeForm key={state.sentAt} email={state.email} next={next} busy={sending} />
        <form action={send} className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <input type="hidden" name="email" value={state.email} />
          <button className="underline disabled:opacity-60" disabled={sending}>{sending ? "Sending…" : "Resend code"}</button>
          <a href={loginHref} className="underline">Change email</a>
        </form>
      </> : <form action={send}>
        <label htmlFor="sign-in-email" className="text-sm font-semibold">Enter email</label>
        <input id="sign-in-email" name="email" type="email" autoComplete="email" maxLength={254} required
          placeholder="you@example.com" className={fieldClass} value={email} onChange={event => setEmail(event.target.value)} disabled={sending} />
        <button className={buttonClass} disabled={sending}>{sending ? "Continuing…" : "Continue"}</button>
      </form>}
      {pinEnabled && !usePin && !state.portals && <div className="mt-5 border-t border-slate-200 pt-4 text-center">
        <p className="mb-2 text-sm text-slate-600">Already have a PIN from SEN?</p>
        <button type="button" onClick={() => setUsePin(true)} disabled={sending}
          className="w-full rounded-xl border border-blue-300 bg-blue-50 px-4 py-3 font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-60">
          Use customer PIN
        </button>
      </div>}
      {!usePin && state.error ? <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p> : null}
    </div>
  </main>;
}
