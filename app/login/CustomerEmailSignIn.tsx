"use client";

import { useActionState, useState } from "react";
import { accountPortals, portalLabels } from "@/lib/auth/portals";
import type { AccountRole } from "@/lib/constants/routes";
import { customerPinPattern } from "@/lib/auth/customer-pin-format";
import {
  activateCustomerPin, signInStaffFromEmail, signInWithCustomerPin, startEmailSignIn, startOrderSignIn,
  verifyCustomerEmailCode, type EmailSignInState,
} from "./customer-email-actions";

const fieldClass = "mt-2 h-[50px] w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-950 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100";
const buttonClass = "mt-5 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#143966] px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-[#0b2b52] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-60";
const linkClass = "cursor-pointer font-semibold text-[#165b9b] underline-offset-4 hover:underline disabled:opacity-60";

function SignInButton({ busy }: { busy: boolean }) {
  return <button className={buttonClass} disabled={busy}>
    {busy ? "Signing in…" : "Sign in"}
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12h15m-6-6 6 6-6 6"/>
    </svg>
  </button>;
}

function Alert({ message }: { message?: string }) {
  return message ? <p role="alert" className="mt-3 text-sm text-red-700">{message}</p> : null;
}

function EmailField({ email, setEmail }: { email: string; setEmail?: (value: string) => void }) {
  return <label className="block text-sm font-semibold" htmlFor="sign-in-email">
    {setEmail ? "Enter email" : "Email"}
    <span className="relative mt-2 block">
      <svg aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" width="19" height="19"
        viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/>
      </svg>
      <input id="sign-in-email" name="email" type="email" autoComplete="username" maxLength={254} required
        placeholder="you@example.com" className={fieldClass + " mt-0! pl-11! font-normal read-only:bg-slate-50"}
        value={email} readOnly={!setEmail} onChange={event => setEmail?.(event.target.value)} />
    </span>
  </label>;
}

function PinForm({ email, next, setEmail, busy, digits }: {
  email: string; next: string | null; setEmail?: (value: string) => void; busy: boolean; digits?: number;
}) {
  const [error, signIn, signingIn] = useActionState(signInWithCustomerPin.bind(null, next), "");
  return <form action={signIn}>
    <EmailField email={email} setEmail={setEmail} />
    <label htmlFor="customer-pin" className="mt-5 block text-sm font-semibold">Please enter your {digits ?? 4}-digit PIN</label>
    <input id="customer-pin" name="pin" type="password" autoComplete="current-password" inputMode="numeric"
      minLength={digits ?? 4} maxLength={digits ?? 6} pattern={customerPinPattern} required autoFocus={!setEmail}
      className={fieldClass + " tracking-[.25em]"} disabled={busy || signingIn} />
    <Alert message={error} />
    <SignInButton busy={signingIn || busy} />
  </form>;
}

function ActivatePinForm({ email, next, busy }: { email: string; next: string | null; busy: boolean }) {
  const [error, verify, verifying] = useActionState(activateCustomerPin.bind(null, next, email), "");
  return <form action={verify}>
    <p role="status" className="mb-5 text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">
      We sent a 4-digit PIN to <strong>{email}</strong>. Enter it within 5 minutes. Use this same PIN next time.
    </p>
    <label htmlFor="setup-pin" className="text-sm font-semibold">Please enter your 4-digit PIN</label>
    <input id="setup-pin" name="code" type="password" className={fieldClass + " tracking-[.25em]"}
      autoComplete="one-time-code" inputMode="numeric" pattern="[0-9০-৯]{4}" minLength={4} maxLength={4} required
      autoFocus disabled={verifying || busy} />
    <Alert message={error} />
    <SignInButton busy={verifying || busy} />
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

async function openPanel(_previous: string, form: FormData) {
  form.set("action", "login");
  try {
    const response = await fetch("/api/al-attara", { method: "POST", body: form });
    const result = await response.json();
    if (response.ok && result.ok) {
      // The panel is served by the storefront, outside the Next.js router.
      window.location.replace("/manage");
      return "";
    }
    return result.error || "Check your email and password.";
  } catch {
    return "Unable to sign in. Please try again.";
  }
}

function StaffForm({ email, next, role }: { email: string; next: string | null; role: AccountRole | "attara" }) {
  const [selected, setSelected] = useState<AccountRole>(role === "attara" ? "customer" : role);
  const [error, signIn, signingIn] = useActionState(role === "attara" ? openPanel : signInStaffFromEmail.bind(null, email, next), "");
  const [show, setShow] = useState(false);
  return <form action={signIn} onReset={event => {
    // React resets the form after a failed action. Clear only the password, keeping the selected portal.
    event.preventDefault();
    const password = event.currentTarget.elements.namedItem("password");
    if (password instanceof HTMLInputElement) password.value = "";
    setShow(false);
  }}>
    <EmailField email={email} />
    <label htmlFor="staff-password" className="mt-5 block text-sm font-semibold">Password</label>
    <div className="relative">
      <input id="staff-password" className={fieldClass + " pr-16!"} name="password" type={show ? "text" : "password"}
        autoComplete="current-password" autoFocus required disabled={signingIn} />
      <button type="button" className={linkClass + " absolute right-3 top-2 h-[50px] px-1 text-sm"}
        aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
    </div>
    {role === "customer" ? <input type="hidden" name="portal" value="customer" /> : role !== "attara" && <fieldset className="mt-5 min-w-0" disabled={signingIn}>
      <legend className="text-sm font-semibold">Sign in as</legend>
      <div className="mt-2 flex gap-1 rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200">
        {accountPortals(role).map(portal => (
          <label key={portal} className="relative min-w-0 flex-1 cursor-pointer">
            <input type="radio" name="portal" value={portal} required className="peer sr-only"
              checked={selected === portal} onChange={() => setSelected(portal)} />
            <span className="flex min-h-11 items-center justify-center rounded-lg text-xs font-semibold text-slate-600 transition hover:bg-white/60 peer-checked:bg-[#143966] peer-checked:text-white peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600 sm:text-sm">
              {portal === "admin" ? "Admin" : portalLabels[portal]}
            </span>
          </label>
        ))}
      </div>
    </fieldset>}
    <Alert message={error} />
    <SignInButton busy={signingIn} />
  </form>;
}

export function CustomerEmailSignIn({ next, loginHref, pinEnabled, startWithPin, employeeIdHref }: {
  next: string | null; loginHref: string; pinEnabled: boolean; startWithPin: boolean; employeeIdHref?: string;
}) {
  const [email, setEmail] = useState("");
  const [state, send, sending] = useActionState<EmailSignInState, FormData>(startEmailSignIn, {});
  const direct = pinEnabled && startWithPin && !state.step;
  const step = direct ? "pin" : state.step;
  const address = state.email ?? email;
  const retry = step === "pin" || step === "setup" || step === "code";
  return <div>
    <h2 className="mb-7 text-3xl font-bold tracking-tight text-[#102b4e]">Sign in</h2>
    {state.step === "password" ? <StaffForm key={address + state.staffRole} email={address} next={next} role={state.staffRole} />
      : step === "pin" ? <>
        {state.sentAt && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">We sent your existing PIN to your email.</p>}
        <PinForm key={state.sentAt} email={address} next={next} busy={sending} digits={state.digits} setEmail={direct ? setEmail : undefined} />
      </> : step === "setup" ? <ActivatePinForm key={state.sentAt} email={address} next={next} busy={sending} />
      : step === "code" ? <CodeForm key={state.sentAt} email={address} next={next} busy={sending} />
      : <form action={send}>
        <EmailField email={email} setEmail={setEmail} />
        <SignInButton busy={sending} />
        {employeeIdHref && <a className={linkClass + " mt-4 block text-center text-sm"} href={employeeIdHref}>Use employee ID</a>}
      </form>}
    <Alert message={state.error} />
    {step && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
      {retry && <form action={send}>
        <input type="hidden" name="email" value={address} />
        <input type="hidden" name="retry" value="yes" />
        <button className={linkClass} disabled={sending || !address.trim()}>
          {sending ? "Sending…" : step === "pin" ? "Forgot PIN? Resend to email" : step === "setup" ? "Resend PIN" : "Resend code"}
        </button>
      </form>}
      {state.step === "password" && (state.staffRole === "attara" ? <form action={send}>
        <input type="hidden" name="email" value={address} />
        <input type="hidden" name="customer" value="yes" />
        <button type="submit" className={linkClass} disabled={sending}>Continue as customer</button>
      </form> : <a href="/forgot-password" className={linkClass}>Forgot password?</a>)}
      <a href={loginHref} className={linkClass}>Change email</a>
    </div>}
  </div>;
}
