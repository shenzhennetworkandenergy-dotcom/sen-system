"use client";

import { useActionState } from "react";
import { startAttaraSignIn, verifyCustomerEmailCode } from "./customer-email-actions";

const button = "mt-5 w-full cursor-pointer rounded-lg bg-[#153c31] px-5 py-3.5 font-semibold text-white hover:bg-[#245544] disabled:opacity-60";
const field = "mt-2 h-12 w-full rounded-lg border border-[#b9c8c1] bg-white px-3 text-base focus:outline-2 focus:outline-[#23644f]";

export function AttaraSignIn({ id, next, back }: { id: string; next: string; back: string }) {
  const [state, send, sending] = useActionState(startAttaraSignIn.bind(null, id), {});
  const [error, verify, verifying] = useActionState(verifyCustomerEmailCode.bind(null, next), "");
  const busy = sending || verifying;
  const sent = state.step === "code" && state.email;
  return <main className="grid min-h-screen place-items-center bg-[#f7f6ef] px-4 py-10 text-[#133c31]">
    <section data-inline-sign-in className="w-full max-w-md">
      <div className="mb-6 flex items-center justify-between">
        <span className="font-serif text-3xl">Al Attara</span>
        <a href={back} className="text-sm underline underline-offset-4">Back to product</a>
      </div>
      <div className="rounded-2xl border border-[#d8ded8] bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#886129]">Order now</p>
        <h1 className="mt-2 font-serif text-3xl">{sent ? "Check your email" : "Sign in to order"}</h1>
        {sent ? <>
          <p role="status" className="mt-3 text-sm leading-6 text-[#455d54]">We sent a 4-digit code to <strong className="break-all">{state.email}</strong>. It expires in 5 minutes.</p>
          <form action={verify} className="mt-5">
            <label className="text-sm font-semibold">Email code
              <input name="code" autoFocus required type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
                readOnly={busy} className={field + " text-center text-2xl tracking-[.55em]"} onChange={event => {
                  const input = event.currentTarget;
                  input.value = input.value.replace(/\D/g, "");
                  if (input.value.length === 4 && !busy) input.form?.requestSubmit();
                }} />
            </label>
            {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
            <button disabled={busy} className={button}>{verifying ? "Verifying…" : "Continue to order"}</button>
          </form>
          <form action={send} className="mt-5 flex justify-between text-sm font-medium">
            <input type="hidden" name="email" value={state.email} />
            <a href={"/login?" + new URLSearchParams({ next })} className="underline underline-offset-4">Change email</a>
            <button name="retry" value="yes" disabled={busy} className="cursor-pointer underline underline-offset-4">{sending ? "Sending…" : "Resend code"}</button>
          </form>
        </> : <>
          <p className="mt-3 text-sm leading-6 text-[#455d54]">Enter your email to receive a 4-digit code. Your fragrance selection will be saved while you sign in.</p>
          <form action={send} className="mt-5">
            <label className="text-sm font-semibold">Email address
              <input type="email" name="email" autoComplete="email" className={field} placeholder="you@example.com" maxLength={254} required readOnly={sending} />
            </label>
            <button disabled={busy} className={button}>{sending ? "Sending…" : "Send code"}</button>
          </form>
        </>}
        {state.error && <p role="alert" className="mt-3 text-sm text-red-800">{state.error}</p>}
      </div>
    </section>
  </main>;
}
