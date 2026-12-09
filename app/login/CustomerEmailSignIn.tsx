"use client";

import { useActionState } from "react";
import { requestCustomerEmailCode, verifyCustomerEmailCode } from "./customer-email-actions";

const fieldClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-950";
const buttonClass = "mt-4 w-full rounded-xl bg-[#1e375b] px-4 py-3 font-semibold text-white disabled:opacity-60";

function CodeForm({ email, next, busy }: { email: string; next: string | null; busy: boolean }) {
  const [error, verify, verifying] = useActionState(verifyCustomerEmailCode.bind(null, next), "");
  return <form action={verify}>
    <p className="mb-4 text-sm text-slate-600" role="status">We sent a four-character code to <strong>{email}</strong>.</p>
    <label htmlFor="sign-in-code" className="text-sm font-semibold">Enter code</label>
    <input id="sign-in-code" name="code" autoComplete="one-time-code" autoCapitalize="characters"
      spellCheck={false} maxLength={4} pattern="[2-9A-HJ-NP-Za-hj-np-z]{4}" required
      className={`${fieldClass} font-mono tracking-[0.25em]`}
      disabled={verifying || busy}
      onChange={(event) => {
        const input = event.currentTarget;
        input.value = input.value.toUpperCase();
        if (/^[2-9A-HJ-NP-Z]{4}$/.test(input.value)) input.form?.requestSubmit();
      }} />
    {error ? <p className="mt-3 text-sm text-red-700" role="alert">{error}</p> : null}
    <button className={buttonClass} disabled={verifying || busy}>{verifying ? "Signing in…" : "Sign in"}</button>
  </form>;
}

export function CustomerEmailSignIn({ next, loginHref }: { next: string | null; loginHref: string }) {
  const [state, send, sending] = useActionState(requestCustomerEmailCode, {});
  return <main className="mx-auto max-w-md px-6 py-16">
    <h1 className="mb-6 text-3xl font-bold">Sign in</h1>
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      {state.email ? <>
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
        <button className={buttonClass} disabled={sending}>{sending ? "Sending…" : "Send code"}</button>
      </form>}
      {state.error ? <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p> : null}
    </div>
  </main>;
}
