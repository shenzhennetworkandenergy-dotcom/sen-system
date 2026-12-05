"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFormStatus } from "react-dom";
import { portalLabels } from "@/lib/auth/portals";
import type { AccountRole } from "@/lib/constants/routes";
import { loginAction, previewStaffPortals } from "./actions";

const inputClass = "mt-1 w-full rounded-lg border p-3 font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

function LoginButton({ bangla }: { bangla: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}
    className="rounded-lg bg-[var(--primary)] px-4 py-3 font-bold text-[var(--primary-foreground)] disabled:opacity-60">
    {bangla ? (pending ? "লগইন হচ্ছে…" : "লগইন করুন") : (pending ? "Signing in…" : "Login")}
  </button>;
}

export function LoginForm({ next, useUsername, usePhone, pinEnabled }: {
  next?: string | null;
  useUsername: boolean;
  usePhone: boolean;
  pinEnabled: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revision = useRef(0);
  const checkedRevision = useRef<number | null>(null);
  const [portals, setPortals] = useState<readonly AccountRole[]>([]);
  const bangla = usePhone || useUsername;

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function checkPortals(minimumPasswordLength = 1) {
    if (bangla || !formRef.current || checkedRevision.current === revision.current) return;
    const data = new FormData(formRef.current);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (!email || password.length < minimumPasswordLength) return;
    const currentRevision = revision.current;
    checkedRevision.current = currentRevision;
    try {
      const choices = await previewStaffPortals(data);
      if (revision.current === currentRevision) setPortals(choices);
    } catch {
      // The ordinary sign-in path still validates the credentials and uses the default portal.
    }
  }

  function credentialsChanged(event: FormEvent<HTMLFormElement>) {
    if (bangla || !(event.target instanceof HTMLInputElement) ||
      !["email", "password"].includes(event.target.name)) return;
    revision.current++;
    setPortals([]);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void checkPortals(6); }, 1100);
  }

  return <form ref={formRef} action={loginAction} className="mt-8 grid gap-4"
    onInput={credentialsChanged}
    onSubmit={() => {
      revision.current++;
      if (timer.current) clearTimeout(timer.current);
    }}>
    {next ? <input type="hidden" name="next" value={next} /> : null}
    <label className="font-semibold">
      {useUsername ? "ইউজারনেম" : usePhone ? "ফোন নম্বর" : "Email or employee ID"}
      <input name={useUsername ? "username" : usePhone ? "phone" : "email"}
        type={usePhone ? "tel" : "text"} autoCapitalize="none" autoComplete="username"
        placeholder={usePhone ? "01XXXXXXXXX" : undefined} maxLength={254} required className={inputClass} />
    </label>
    <label className="font-semibold">
      {bangla ? "পাসওয়ার্ড" : "Password"}
      <input name="password" type="password" autoComplete="current-password"
        inputMode={usePhone || (useUsername && pinEnabled) ? "numeric" : undefined}
        aria-describedby={pinEnabled ? "customer-pin-login-help" : undefined}
        onBlur={(event) => {
          if (!(event.relatedTarget instanceof HTMLButtonElement && event.relatedTarget.type === "submit")) void checkPortals();
        }}
        required className={inputClass} />
    </label>
    {pinEnabled && <p id="customer-pin-login-help" className="-mt-2 text-sm text-[var(--muted-text)]">নতুন কাস্টমার PIN ৪ থেকে ৬ সংখ্যার।</p>}
    {portals.length > 1 && <fieldset className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 pb-3 text-slate-900">
      <legend className="px-1 font-semibold">Which portal do you want to open?</legend>
      <div className="mt-2 grid gap-2">
        {portals.map((portal, index) => <label key={portal}
          className="flex cursor-pointer items-center gap-3 rounded-lg border border-blue-100 bg-white px-3 py-2.5 text-sm font-semibold has-[:checked]:border-blue-500">
          <input type="radio" name="portal" value={portal} defaultChecked={index === 0} className="accent-blue-700" />
          {portalLabels[portal]}
        </label>)}
      </div>
    </fieldset>}
    <LoginButton bangla={bangla} />
  </form>;
}
