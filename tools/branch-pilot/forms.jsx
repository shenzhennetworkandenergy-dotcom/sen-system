import Image from "next/image"
import { products, money } from "./catalog.mjs"
import { accounts, buyerRecords } from "./operations.mjs"

export function Picture({src,alt="",className=""}){
  return <Image unoptimized loading="eager" className={className} src={src} width={480} height={320} alt={alt}/>
}

export function Form({ctx,op,values={},children,className=""}){
  const {work,lang,b,view,locale}=ctx
  const fields={revision:work.revision,view,branch:b.id,locale,lang,op,...values}
  return <form action="/act" method="post" className={className} encType={op==="save"?"multipart/form-data":undefined}>
    {Object.entries(fields).map(([k,v])=><input type="hidden" key={k} name={k} value={v??""}/>)}
    {children}
  </form>
}
export function Login({ctx}){
  const {t,work,b,role,query}=ctx
  const mail=work.mail?.site===b.id?work.mail:null
  const labels={buyer:t("客户","Customer"),staff:t("销售","Sales"),central:t("总部管理","SEN headquarters"),editor:t("网站编辑","Website editor")}
  return <div className="grid duo">
    <section className="panel">
      <small>{b.countryName} / {b.industry} / {b.code}</small>
      <h2>{t("测试邮箱登录","Demo email sign-in")}</h2>
      <p>{t("仅限本机测试账户。不会发送邮件。","Use a local test account. No email will be sent.")}</p>
      <Form ctx={ctx} op="mail" className="stack">
        <label>{t("电子邮箱","Email")}
          <select name="email" defaultValue={mail?.email||(query.account==="hq"?"hq@example.test":role!=="guest"?work.actor:"buyer@example.test")}>
            {Object.entries(accounts).filter(([,a])=>a.branches.includes(b.id)).map(([email,a])=><option key={email} value={email}>{labels[a.role]} · {email}</option>)}
          </select>
        </label>
        <button>{t("获取测试验证码","Get test code")}</button>
      </Form>
    </section>
    <section className="panel">
      <h2>{t("本地收件箱","Local inbox")}</h2>
      {mail?<Form ctx={ctx} op="verify" className="stack">
        <span>{mail.email}</span>
        <b className="otp">{mail.code}</b>
        <label>{t("验证码","Code")}<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required/></label>
        <button>{t("确认登录","Confirm sign-in")}</button>
      </Form>:<p>{t("选择测试角色并获取验证码，在这里确认登录。","Choose a test role and request a code to sign in here.")}</p>}
    </section>
  </div>
}

export function Cart({ctx}){
  const {work,b,t,lang,link}=ctx
  const lines=Object.values(buyerRecords(work,b.id).cart)
  const total=lines.reduce((n,r)=>n+r.quantity*r.unit,0)
  return <section className="panel">
    {lines.map(row=><div key={row.id} className="line">
      <b>{products.find(p=>p.id===row.id).title[lang]}</b>
      <span>{row.quantity} × {money(row.unit,b.currency)}</span>
      <Form ctx={ctx} op="remove" values={{id:row.id}}><button className="muted">{t("移除","Remove")}</button></Form>
    </div>)}
    {!lines.length?<p>{t("购物车为空","Your cart is empty")}</p>:
      <Form ctx={ctx} op="checkout" className="line">
        <h2>{money(total,b.currency)}</h2>
        <button>{t("提交测试订单","Place test order")}</button>
      </Form>}
    <a className="text" href={link("products")}>{t("浏览产品","Browse products")} →</a>
  </section>
}
