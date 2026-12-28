"use client";

import { useEffect, useState } from "react";
import { SignInShell } from "@/app/login/SignInShell";
import { ChineseSignIn, CustomerEmailSignIn } from "@/app/login/CustomerEmailSignIn";

function TestInbox({ email, step, zh, sentAt }) {
  const [pin, setPin] = useState("");
  useEffect(() => {
    if (!sentAt || !email || !["pin", "setup"].includes(step)) return;
    const controller = new AbortController();
    fetch("/inbox", { method: "POST", body: JSON.stringify({ email }), signal: controller.signal })
      .then(response => response.json()).then(value => { if (typeof value === "string") setPin(value); })
      .catch(() => {});
    return () => controller.abort();
  }, [sentAt, step, email]);
  return <aside className="mt-6 border-t border-slate-200 pt-4 text-sm leading-relaxed text-slate-600">
    {pin ? <p role="status" className="rounded-xl bg-sky-50 px-4 py-3 text-blue-950">
      {zh ? "本机测试收件箱" : "Local test inbox"} · PIN <strong className="ml-2 text-lg tracking-widest">{pin}</strong>
    </p> : step === "password" ? <p>{zh ? "本机测试密码" : "Local test password"} · <strong>WaqiaDemo!</strong></p> :
      step === "pin" ? <p>{zh ? "请使用上次的测试 PIN 码，或点击上方链接重新发送。" : "Use your previous test PIN or request a reminder above."}</p>
      : <><p className="font-medium text-slate-700">{zh ? "仅限 @example.test 测试邮箱，不会发送邮件。" : "Use @example.test only. No email will be sent."}</p>
        <p>{zh ? "客户" : "Customer"} · <strong>buyer@example.test</strong></p>
        <p>{zh ? "管理员" : "Admin"} · <strong>admin@example.test</strong></p></>}
  </aside>;
}

export default function Login({ language, names, logo, startWithPin, next }) {
  const [lang, setLang] = useState(language);
  const zh = lang === "zh";
  function changeLanguage(value) {
    setLang(value);
    const url = new URL(location.href);
    url.searchParams.set("lang", value);
    window.history.replaceState(null, "", url);
    document.documentElement.lang = value === "en" ? "en" : "zh-CN";
    document.cookie = "waqia_lang=" + value + "; Path=/; SameSite=Strict";
  }
  const href = "/login?lang=" + lang + (next ? "&next=/cart" : "");
  return <SignInShell company={{ name: zh ? names.zh : names.en.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()), logo, zh }}>
    <nav className="mb-7 flex items-center justify-between text-sm font-semibold text-blue-900">
      <a href={"/?lang=" + lang}>← {zh ? "首页" : "Home"}</a>
      <div className="waqia-lang">
        <button type="button" aria-pressed={zh} onClick={() => changeLanguage("zh")}>中文</button>
        <button type="button" aria-pressed={!zh} onClick={() => changeLanguage("en")}>English</button>
      </div>
    </nav>
    <ChineseSignIn.Provider value={zh}>
      <CustomerEmailSignIn next={next} loginHref={href} pinEnabled startWithPin={startWithPin}
        afterStep={(email, step, sentAt) => <TestInbox key={"inbox-" + (sentAt ?? step)} email={email} step={step} sentAt={sentAt} zh={zh} />} />
    </ChineseSignIn.Provider>
  </SignInShell>;
}
