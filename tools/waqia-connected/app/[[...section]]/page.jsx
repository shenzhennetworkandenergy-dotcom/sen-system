import { localizedProduct, alphabetic, orderable } from "@/lib/waqia/catalogue.mjs";
import OrderRequest from "../OrderRequest";
import { exampleView } from "../../catalogue-fixtures.mjs";
import { randomUUID } from "node:crypto";
import { redirect, notFound } from "next/navigation";
import { money } from "@/lib/customers/shenzhen-scope";
import { initial } from "@/lib/waqia/content.mjs";
import { context, master } from "../session";
import Store from "../../../waqia-preview/app/Store";
import Login from "../Login";

export const dynamic="force-dynamic";
export const runtime="nodejs";

function Account({ profile, lang, t, saved, details, ordered, catalogue }) {
  const statuses={reviewing:t("审核中","In review"), approved:t("已批准","Approved"),
    quoted:t("已报价","Issued"), rejected:t("已拒绝","Rejected"), accepted:t("已接受","Accepted"), declined:t("未接受","Declined")};
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
  return <main className="sz-wrap"><div>
    <small>Shenzhen Waqia · CN · CNY</small>
    <h1>{details?t("个人资料","My Profile"):t("我的账户","My Dashboard")}</h1>
    {ordered && <p role="status" className="sz-state">{t("订购申请已提交，等待深圳团队确认。未收取任何费用。","Order request sent to Shenzhen for confirmation. No payment was taken.")}</p>}
      {saved && <p role="status" className="sz-state">{t("询价已提交至深圳业务团队。","Your quotation request is with the Shenzhen team.")}</p>}
    <article className="sz-line"><div><h2>{profile.name}</h2><p>{profile.email}</p>
      {profile.company && <p>{profile.company}</p>}
      <small>{t("深圳客户编号","Shenzhen customer ID")} · {profile.id}</small></div>
      <a href={"/products?lang="+lang} className="sz-action">{t("浏览产品","View products")} →</a>
    </article>
    <div className="sz-line mt-8"><h2>{catalogue?t("我的询价与订购申请","Quotations & order requests"):t("我的报价单","My quotations")} · {profile.quotes.length}</h2>
      <a href={"/quote?lang="+lang}>{t("申请报价","Request a Quote")} →</a></div>
    {!profile.quotes.length && <article>{t("暂无报价记录。","You have no quotations yet.")}</article>}
    {profile.quotes.map(q=><article key={q.id} className="sz-line">
      <div><small>{q.id.startsWith("SZ-OR-")?t("订购申请 · ","Order request · "):""}{q.id}</small><h2>{q.product}</h2><p>{money(q.unit)} × {q.quantity} · <b>{money(q.unit*q.quantity)}</b></p>
        <small>{t("有效期至","Valid through")} {q.expires} · {t("上海时间","Shanghai")}</small></div>
      <span className="sz-state">{q.expires<date && ["reviewing","approved","quoted"].includes(q.state)?t("已过期","Expired"):statuses[q.state]}</span>
    </article>)}
  </div></main>;
}
function Request({lang,items,t,query}) {
  const options=items.filter(p=>p.price!=null && p.available>0);
  const selected=(query.item||"").split(", ").map(part=>{
    const [sku,qty="1"]=part.split(" × ");
    return {item:options.find(p=>p.sku===sku),qty:Number(qty)};
  });
  const valid=selected.every(line=>line.item && Number.isSafeInteger(line.qty) && line.qty>0 && line.qty<=line.item.available);
  const lines=valid?selected:[{item:options[0],qty:1}];
  return <main className="sz-wrap"><div>
    <small>Shenzhen Waqia · CNY</small><h1>{t("申请报价","Request a Quote")}</h1>
    {query.changed && <p role="alert" className="sz-note">{t("价格或数量已更改。请重新核对后提交。","Price or availability changed. Check the listing before submitting again.")}</p>}
    {options.length===0 || (query.item && !valid) ?
      <article><p>{query.item}</p><p>{t("当前没有有效价格或库存，请联系深圳分公司。","No current price or availability for this selection. Please contact Shenzhen.")}</p>
        <a href={"/contact?lang="+lang}>{t("联系我们","Contact us")} →</a></article>
    :<form method="post" action={"/submit?lang="+lang}>
      <input type="hidden" name="request" value={randomUUID()}/>
      {lines.map(({item,qty})=><article key={item.id} className="grid gap-5 md:grid-cols-[1fr_150px]">
        <label>{t("产品和单价","Product and unit price")}
          <select className="sz-entry" name="item" defaultValue={item.id+":"+item.revision}>
            {(valid?[item]:options).map(p=><option key={p.id} value={p.id+":"+p.revision}>{p.sku} · {p.name} · {p.displayPrice}</option>)}
          </select></label>
        <label>{t("数量","Quantity")}<input className="sz-entry" name="quantity" type="number" min="1" max={valid?item.available:100000} defaultValue={qty} required/></label>
      </article>)}
      <div className="sz-line mt-6">
        <p>{t("提交询价不会扣款或预留库存。","Requests do not charge you or reserve stock.")}</p>
        <button className="sz-action">{t("提交询价","Submit request")} →</button>
      </div>
    </form>}
  </div></main>;
}
export default async function Page({params,searchParams}) {
  const ctx=await context();
  const {lang,profile}=ctx,t=(zh,en)=>lang==="zh"?zh:en;
  const path="/"+((await params).section??[]).join("/");
  const query=Object.fromEntries(Object.entries(await searchParams).filter(([,v])=>typeof v==="string"));
  if(path==="/login"){
    if(profile) redirect("/account?lang="+lang);
    const publication=ctx.live ? await master().catch(()=>null) : null;
    return <Login ctx={ctx} query={query} identity={publication?.content?.identity}/>;
  }
  if(["/admin","/employee","/forgot-password"].includes(path)) notFound();
  if(!profile && ["/account","/profile","/quote","/cart"].includes(path)) {
    const p=new URLSearchParams({lang,next:path});
    if(path==="/quote"&&query.item)p.set("item",query.item.slice(0,1024));
    if(ctx.catalogue&&path==="/quote"&&query.order)p.set("order",query.order.slice(0,36));
    redirect("/login?"+p);
  }
  const detail=ctx.catalogue&&/^\/products\/[a-f0-9-]{36}$/i.test(path)?path.slice(10):"";
  const central=await master(detail).catch(()=>null);
  const items=(central?.items||[]).map(p=>{
    if(ctx.catalogue) {
      const item=localizedProduct(p,lang);
      if(!ctx.live)exampleView(item,p,lang,initial);
      return {...item,displayPrice:p.price==null?"":money(p.price)};
    }
    // Localized presentation maps to the sample master SKU. No fallback price or availability.
    const copy=ctx.live ? undefined : initial.products.find((_,i)=>p.sku==="NET-"+String(i+1).padStart(3,"0"));
    const name=lang==="zh" && copy?copy.title.zh:p.name;
    return {...p,name,description:copy?.body[lang]||p.model,image:copy?.image||central?.content?.identity.logo||initial.identity.logo,
      search:[p.name,name,p.sku,p.model,copy?.title.zh].join(" ").toLowerCase(),
      displayPrice:p.price===null?t("询价","On request"):money(p.price)};
  });
  if(ctx.catalogue)items.sort(alphabetic);
  const selection=items.find(item=>item.id===query.order);
  const body=ctx.catalogue&&path==="/quote"&&query.order?<OrderRequest lang={lang} request={randomUUID()}
    changed={query.changed} product={orderable(selection)?selection:null}/>:["/profile","/account"].includes(path)?<Account profile={profile} lang={lang} t={t} saved={query.submitted==="1"}
    catalogue={ctx.catalogue} ordered={query.ordered==="1"} details={path==="/profile"}/>:path==="/quote"?<Request items={items} lang={lang} t={t} query={query}/>:null;
  return <Store path={path} query={query} lang={lang} profile={profile}
    connected={{body,items,catalogue:ctx.catalogue,live:ctx.live,content:central?.content,categories:central?.categories||[],offline:!central}}/>;
}
