"use client";

import { useActionState } from "react";
import { portalLabels } from "@/lib/auth/portals";
import type { AccountRole } from "@/lib/constants/routes";
import { signInStaffFromEmail, startEmailSignIn, verifyCustomerEmailCode } from "./customer-email-actions";

const fieldClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-950";
const buttonClass = "mt-4 w-full rounded-xl bg-[#1e375b] px-4 py-3 font-semibold text-white disabled:opacity-60";

function CodeForm({ email, next, busy }: { email: string; next: string | null; busy: boolean }) {
  const [error, verify, verifying] = useActionState(verifyCustomerEmailCode.bind(null, next), "");
  return <form action={verify}>
    <p className="mb-4 text-sm text-slate-600" role="status">We sent a four-digit code to <strong>{email}</strong>.</p>
    <label htmlFor="sign-in-code" className="text-sm font-semibold">Enter code</label>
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

export function CustomerEmailSignIn({ next, loginHref }: { next: string | null; loginHref: string }) {
  const [state, send, sending] = useActionState(startEmailSignIn, {});
  return <main className="mx-auto max-w-md px-6 py-16">
    <h1 className="mb-6 text-3xl font-bold">Sign in</h1>
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      {state.email && state.portals ? <>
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
          placeholder="you@example.com" className={fieldClass} disabled={sending} />
        <button className={buttonClass} disabled={sending}>{sending ? "Continuing…" : "Continue"}</button>
      </form>}
      {state.error ? <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p> : null}
    </div>
  </main>;
}
