import { cookies,headers } from "next/headers"
import "./hub.css"
import { notFound } from "next/navigation"
import { cookie,current,local,guest } from "../session.mjs"
import { Sites, Directory, Navigation } from "../hub"
import { membership, permitted, buyerRecords } from "../operations.mjs"
import { Cart, Login, Form, Picture } from "../forms"
import { Desk, Orders } from "../desk"
import { Editor } from "../editor"
import { Brand, Company, Home, Products } from "../storefront"

export const dynamic="force-dynamic"

function Notice({ctx}){
  const {t,query}=ctx
  const messages={
    stale:t("内容已更新，请刷新后重试。","This form is stale. Refresh and try again."),
    stock:t("可售库存不足。","Insufficient available stock."),
    price:t("价格已更改或失效。请重新添加产品或询价。","Price changed or unavailable. Remove and add the item again or request a quote."),
    expired:t("报价已失效。","Quote expired."),
    duplicate:t("收货单号已存在。","This receipt already exists."),
    code:t("验证码错误或已过期。","Incorrect or expired code."),
    image:t("请使用更小的 PNG、JPG 或 WebP 图片。","Use a smaller PNG, JPG or WebP."),
    denied:t("当前角色无此权限。","This account does not have access.")
  }
  if(query.error)return <p className="alert" role="alert">{Object.hasOwn(messages,query.error)?messages[query.error]:t("未保存，请检查输入。","Not saved. Check the supplied fields.")}</p>
  if(query.done&&query.done!=="verify")return <p className="success" role="status">{query.done==="restore"?t("旧版已恢复到草稿。请预览后发布。","Previous version restored to draft. Preview and publish to apply."):t("本地操作成功","Updated locally")}</p>
  return null
}

export default async function Page({searchParams}) {
  if(!local(await headers()))notFound()
  const work=current((await cookies()).get(cookie)?.value)||guest()
  const query=Object.fromEntries(Object.entries(await searchParams).filter(([,v])=>typeof v==="string"))
  if(query.branch&&!Object.hasOwn(work.branches,query.branch))notFound()
  const b=work.branches[query.branch||"sz"]
  const role=membership(work,b.id)
  if(!b.active&&!permitted(role,"website"))notFound()
  const view=query.view||"home"
  const locale=b.country==="CN"&&(query.locale||query.lang)!=="en"?"zh":"en"
  const lang=view==="preview"?locale:b.country==="CN"&&query.lang!=="en"?"zh":"en"
  const t=(zh,en)=>lang==="zh"?zh:en
  const link=(next,extra={})=>"?"+new URLSearchParams({branch:b.id,view:next,lang,locale,...extra})
  const ctx={t,b,work,query,view,locale,lang,role,link}
  const names={
    shops:t("所有商店","All demo shops"),sites:t("网站中心","Website manager"),directory:t("联合管理","Linked records"),
    home:t("首页","Home"),products:t("产品中心","Products"),about:t("关于我们","About Us"),
    news:t("新闻","News"),services:t("解决方案","Solutions"),contact:t("联系我们","Contact"),
    responsibility:t("社会责任","Responsibility"),cart:t("购物车","Cart"),profile:t("个人中心","My profile"),
    login:role!=="guest"?t("切换账号","Switch account"):t("登录","Sign in"),
    ops:t("销售与报价","Sales & quotations"),stock:t("库存与采购","Stock & purchases"),
    prices:t("产品录入","Product Entry"),website:t("网站管理","Public Website"),preview:t("草稿预览","Draft preview")
  }
  if(!Object.hasOwn(names,view))notFound()
  const scope={sites:"website",directory:"directory",profile:"buyer",cart:"buyer",ops:"ops",stock:"ops",prices:"prices",preview:"website",website:"website"}[view]
  const allowed=(!scope||permitted(role,scope)) && (b.active || ["home","website","preview","login","sites","directory","contact","news","about","shops"].includes(view) && permitted(role,"website"))
  const cart=role==="buyer"?Object.values(buyerRecords(work,b.id).cart).reduce((n,v)=>n+v.quantity,0):0
  const access=role==="central"||role==="staff"
  const desk=["central","editor"].includes(role)?"sites":access?"ops":role==="buyer"?"profile":"login"
  const central=role==="central"
  const home=view==="home"||view==="preview"
  const control=["directory","sites","website","prices","ops","stock"].includes(view)
  const onShop=b.active&&view!=="preview"&&!control
  const links=b.id==="sz"?["home","products","about","responsibility","news","services","contact"]:["home","products","about","news","contact"]
  const design=view==="preview"&&allowed?b.site.design.draft:b.site.design.published
  return <main lang={lang} className={control?"admin-shell":"store-shell"} style={{"--accent":control?"#104e95":design.color}}>
    <aside className="ribbon">
      <div className="shell">
        <span><i/> {t("本地演示","Local demo")} · {b.name} · {b.currency}</span>
        <div>
          <a href={link("shops")}>{names.shops}</a>
          {role==="guest"&&<a href={link("login",{branch:"sz",account:"hq",lang:"en"})}>SEN Admin</a>}
          <a href={link("login")}>{role!=="guest"?work.actor:t("测试账号","Demo accounts")}</a>
          {role!=="guest"&&<Form ctx={ctx} op="logout"><button>{t("退出","Sign out")}</button></Form>}
        </div>
      </div>
    </aside>
    {view!=="preview"&&<header>
      <div className="shell top">
        {control&&central?<a className="brand" href={link("sites")}><Picture src="/brand/sen-official-logo.png" className="logo"/><strong>SEN · {t("中央管理","Central Admin")}</strong></a>:<Brand ctx={ctx} doc={b.site.published}/>}
        <nav>{onShop&&links.map(v=><a key={v} href={link(v)} aria-current={view===v?"page":undefined}>{names[v]}</a>)}</nav>
        <div className="account">
          {role==="buyer"&&<a href={link("cart")}>{names.cart} ({cart})</a>}
          <a className="primary" href={link(desk)}>{access?t("管理中心","Dashboard"):names[desk]}</a>
          {b.country==="CN"&&<div className="switch">{["zh","en"].map(l=>
            <a key={l} className={lang===l?"selected":""} href={link(view,{...query,lang:l,locale:l,done:"",error:""})}>{l==="zh"?"中文":"EN"}</a>)}</div>}
        </div>
      </div>
      {onShop&&!scope&&view!=="login"&&<form className="search" action="/" method="get">
        <input type="hidden" name="branch" value={b.id}/><input type="hidden" name="lang" value={lang}/><input type="hidden" name="view" value="products"/>
        <input aria-label={t("搜索","Search")} name="q" placeholder={t("搜索产品名称或 SKU","Search products or SKU")} defaultValue={query.q||""}/>
        <button>{t("搜索","Search")}</button>
      </form>}
    </header>}
    {!allowed?<div className="shell area"><h1>{t("请选择有权限的测试账号","Sign in with an authorized test account")}</h1><a className="primary" href={link("login",{branch:b.active?b.id:"sz"})}>{names.login}</a></div>:
      home?<Home ctx={ctx} preview={view==="preview"}/>:<div className="shell area">
        <div className="heading"><div><small>{central?"SEN · Headquarters / "+b.code:b.name} / {b.currency}</small>
          <h1>{names[view]}</h1></div>
        </div>
        {control&&["central","editor"].includes(role)&&<Navigation ctx={ctx}/>}
        <Notice ctx={ctx}/>
        {view==="sites"||view==="shops"?<Sites ctx={ctx}/>:view==="directory"?<Directory ctx={ctx}/>:view==="products"?<Products ctx={ctx}/>:view==="login"?<Login ctx={ctx}/>:view==="cart"?<Cart ctx={ctx}/>:
          view==="profile"?<Orders ctx={ctx}/>:view==="website"?<Editor ctx={ctx}/>:["ops","stock","prices"].includes(view)?<Desk ctx={ctx}/>:<Company ctx={ctx}/>}
      </div>}
    <footer><div className="shell">{b.site.published.identity.name[lang]} · {t("仅供本地测试，不收取款项","Local test data only. No payments.")}</div></footer>
  </main>
}
