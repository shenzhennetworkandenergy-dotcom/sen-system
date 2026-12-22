"use client";

import { useActionState, useState } from "react";
import { accountPhoneInputValue, normalizeAccountPhone } from "@/lib/auth/customer-phone";
import { customerPinHelpBn, customerPinPattern } from "@/lib/auth/customer-pin-format";
import { registerAction, verifyRegistrationAction } from "./actions";

const field = "mt-1 w-full rounded-lg border p-3 font-normal";
const button = "rounded-lg bg-[var(--primary)] px-4 py-3 font-semibold text-[var(--primary-foreground)] disabled:opacity-60";

function suggestPassword(phone: string) {
  const random = new Uint32Array(1);
  const phoneEnding = Number(phone.slice(-6));
  do {
    crypto.getRandomValues(random);
  } while (random[0] >= 4_294_000_000 || random[0] % 1_000_000 === phoneEnding);
  return String(random[0] % 1_000_000).padStart(6, "0");
}

export function RegistrationForm({ next, pinEnabled }: { next: string | null; pinEnabled: boolean }) {
  const [state, register, registering] = useActionState(registerAction, {});
  const [verification, verify, verifying] = useActionState(verifyRegistrationAction, {});
  const [company, setCompany] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [suggested, setSuggested] = useState(false);

  if (state.phoneToVerify) {
    const restart = next ? `/register?${new URLSearchParams({ next })}` : "/register";
    return (
      <form action={verify} className="mt-8 grid gap-4">
        {next ? <input name="next" type="hidden" value={next} /> : null}
        <input name="phone" type="hidden" value={state.phoneToVerify} />
        <label className="font-semibold">
          যাচাই কোড
          <input name="token" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className={field} />
        </label>
        <p className="text-sm text-[var(--muted-text)]">{accountPhoneInputValue(state.phoneToVerify)} নম্বরে পাঠানো ছয় সংখ্যার কোড লিখুন।</p>
        {verification.error ? <p role="alert" className="text-sm text-red-800">{verification.error}</p> : null}
        <button disabled={verifying} className={button}>{verifying ? "যাচাই হচ্ছে…" : "ফোন নম্বর যাচাই করুন"}</button>
        <a href={restart} className="text-sm text-[var(--primary)]">অন্য ফোন নম্বর ব্যবহার করুন</a>
      </form>
    );
  }

  return (
    <form action={register} className="mt-8 grid gap-4">
      {next ? <input name="next" type="hidden" value={next} /> : null}
      <label className="font-semibold">
        পুরো নাম
        <input name="full_name" autoComplete="name" maxLength={200} required className={field} value={fullName} onChange={(event) => setFullName(event.target.value)} />
      </label>
      <label className="font-semibold">
        প্রতিষ্ঠানের নাম (ঐচ্ছিক)
        <input name="company_name" autoComplete="organization" maxLength={200} className={field} value={company} onChange={event => setCompany(event.target.value)} />
        <span className="mt-1 block text-sm font-normal text-[var(--muted-text)]">{company.trim() ? "বিল প্রতিষ্ঠানের নামে হবে। আপনার নাম যোগাযোগের ব্যক্তি হিসেবে থাকবে।" : "খালি রাখলে বিল আপনার নিজের নামে হবে।"}</span>
      </label>
      <label className="font-semibold">
        ফোন নম্বর
        <input
          name="phone"
          type="tel"
          autoComplete="tel-national"
          placeholder="01XXXXXXXXX"
          maxLength={60}
          required
          className={field}
          value={phone}
          onChange={(event) => {
            const entered = event.target.value;
            setPhone(entered);
            const normalized = normalizeAccountPhone(entered);
            if (!password && normalized) {
              setPassword(suggestPassword(normalized));
              setSuggested(true);
            }
          }}
          onBlur={() => {
            const normalized = normalizeAccountPhone(phone);
            if (normalized) setPhone(accountPhoneInputValue(normalized));
          }}
        />
      </label>
      <label className="font-semibold">
        {pinEnabled ? "PIN" : "পাসওয়ার্ড"}
        <input
          name="password"
          type={suggested ? "text" : "password"}
          autoComplete="new-password"
          inputMode="numeric"
          pattern={pinEnabled ? customerPinPattern : "[0-9]{6}"}
          minLength={pinEnabled ? 4 : 6}
          maxLength={6}
          required
          className={field}
          value={password}
          aria-describedby="password-help"
          onChange={(event) => {
            setPassword(event.target.value.replace(pinEnabled ? /[^0-9০-৯]/g : /\D/g, ""));
            setSuggested(false);
          }}
        />
      </label>
      <p id="password-help" className="text-sm text-[var(--muted-text)]">
        {suggested ? "প্রস্তাবিত ছয় সংখ্যা। চাইলে বদলে নিন।" : pinEnabled ? customerPinHelpBn : "ছয়টি সংখ্যা লিখুন।"}
      </p>
      {state.error ? <p role="alert" className="text-sm text-red-800">{state.error}</p> : null}
      <button disabled={registering} className={button}>{registering ? "অ্যাকাউন্ট তৈরি হচ্ছে…" : "অ্যাকাউন্ট তৈরি করুন"}</button>
    </form>
  );
}
