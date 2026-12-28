import { SignInShell } from "@/app/login/SignInShell";
import { initial } from "@/lib/waqia/content.mjs";
import { pending } from "@/lib/waqia/connected.mjs";

export default function Login({ctx,query,identity=initial.identity}) {
  const {lang,dir,challenge,live}=ctx, zh=lang==="zh";
  const t=(a,b)=>zh?a:b;
  const state=pending(dir,challenge);
  const next=["/quote","/cart"].includes(query.next)?query.next:"/account";
  const item=(query.item||"").slice(0,1024);
  const order=ctx.catalogue&&next==="/quote"?(query.order||"").slice(0,36):"";
  const message={
    email:live?t("请输入有效的邮箱地址。","Enter a valid email address."):t("请使用 @example.test 测试邮箱。","Use an @example.test email for the local test."),
    pin:t("PIN 码错误、已过期或账户不可用。","Incorrect or expired PIN, or account unavailable."),
    limit:t("尝试过多，请稍后再试。","Too many attempts. Please try again later."),
    expired:t("请重新输入邮箱。","Please start again with your email."),
    mail:t("邮件发送失败，请重试。","Unable to send mail. Try again."),
  }[query.error];
  const action="/auth?lang="+lang;
  return <SignInShell company={{name:t(identity.name.zh,identity.name.en),logo:identity.logo,zh}}>
    <div className="mb-7 flex items-center justify-between text-sm font-semibold text-blue-900">
      <a href={"/?lang="+lang}>← {t("首页","Home")}</a>
      <nav className="waqia-lang">{["zh","en"].map(code=><a key={code} href={"/login?"+new URLSearchParams({lang:code,next,item,order})}
        aria-current={lang===code?"true":undefined}>{code==="zh"?"中文":"English"}</a>)}</nav>
    </div>
    <h2 className="mb-7 text-3xl font-bold text-[#102b4e]">{t("登录","Sign in")}</h2>
    {message && typeof message==="string" && <p role="alert" className="mb-4 text-sm text-red-700">{message}</p>}
    {state && <p className="mb-4 break-words text-sm leading-relaxed text-slate-600"><strong>{state.email}</strong><br/>
      {state.returning?t("请输入您的 PIN 码。","Enter the PIN you received when you signed up."):
        t("请在 5 分钟内输入邮箱收到的 PIN 码。下次登录时使用相同的 PIN 码。","Enter the emailed PIN within 5 minutes. Use it again next time you sign in.")}</p>}
    <form action={action} method="post">
      <input type="hidden" name="next" value={next}/><input type="hidden" name="item" value={item}/>{order&&<input type="hidden" name="order" value={order}/>}
      <label className="block text-sm font-semibold">{state?t("4 位 PIN 码","4-digit PIN"):t("请输入邮箱地址","Enter email")}
        {state?<input name="pin" type="password" inputMode="numeric" required pattern="[0-9]{4}" maxLength={4} autoComplete={state.returning?"current-password":"one-time-code"} className="sz-entry"/>:
          <input name="email" type="email" autoComplete="email" placeholder={live?undefined:"buyer@example.test"} required className="sz-entry"/>}
      </label>
      <button name="op" value={state?"verify":"start"} className="mt-5 w-full cursor-pointer rounded-xl bg-[#143966] py-3 font-semibold text-white">{t("登录","Sign in")} →</button>
    </form>
    {state&&<form action={action} method="post" className="mt-4 flex justify-between gap-2 text-sm font-semibold text-blue-800">
      <input type="hidden" name="next" value={next}/><input type="hidden" name="item" value={item}/>{order&&<input type="hidden" name="order" value={order}/>}
      <button name="op" value="resend">{state.returning?t("重置 PIN 码","Reset PIN"):t("重新发送","Resend PIN")}</button>
      <button name="op" value="change">{t("更换邮箱","Change email")}</button>
    </form>}
    {!live && <aside className="mt-6 border-t border-slate-200 pt-4 text-sm leading-relaxed text-slate-600">
      {t("本机验证 · 仅限 @example.test 邮箱","Local verification · @example.test addresses only")}<br/>
      <a className="font-semibold text-blue-800 underline" href={ctx.catalogue?"http://127.0.0.1:46324/":"http://127.0.0.1:46304/"} target="_blank" rel="noreferrer">{t("打开本机收件箱","Open local inbox")} ↗</a>
    </aside>}
  </SignInShell>;
}
