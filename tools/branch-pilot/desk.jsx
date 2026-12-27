import { SitePicker } from "./hub"
import { Form } from "./forms"
import { products, offered, listing, money, today } from "./catalog.mjs"
import { buyerRecords } from "./operations.mjs"
import { quotationStatusMeta } from "../../lib/quotations/workflow.ts"

export function Orders({ctx}){
  const {t,lang,b,role,work}=ctx
  const buyer=role==="buyer"
  const {orders,quotes}=buyer?buyerRecords(work,b.id):b
  const names={reviewing:"待报价",quoted:"已报价",converted_to_sale:"已转订单",cancelled:"已取消",reserved:"已预留",dispatched:"已发货"}
  const state=s=>t(names[s],quotationStatusMeta[s]?.label||s[0].toUpperCase()+s.slice(1))
  const find=id=>products.find(p=>p.id===id)
  return <>{buyer&&<div className="identity-bar"><span>{b.countryName} / {b.industry} / {b.name}</span><b>{buyerRecords(work,b.id).client.id}</b></div>}
  <div className="grid duo">
    <section className="panel">
      <h2>{t("报价单","Quotations")} · {quotes.length}</h2>
      {!quotes.length&&<p>{t("暂无询价","No requests yet")}</p>}
      {quotes.map(q=><article className="record" key={q.ref}>
        <div className="line"><b>{q.ref}</b><span className="pill">{state(q.status)}</span></div>
        <p>{find(q.id).title[lang]} × {q.quantity} · {q.day}<br/>{!buyer&&q.buyer}</p>
        {q.unit&&<p><b>{money(q.unit*q.quantity,q.currency)}</b> · {t("有效期至","Valid until")} {q.expiry}</p>}
        {!buyer && q.status==="reviewing"&&<Form ctx={ctx} op="offer" values={{ref:q.ref,currency:b.currency}} className="actions">
          <label>{t("单价","Unit price")} · {b.currency}<input required type="number" step=".01" min=".01" name="amount" defaultValue={listing(b,q.id).price/100||""}/></label>
          <label>{t("有效期至","Valid until")}<input required type="date" name="expiry" min={today(b)} defaultValue={today(b,new Date(Date.parse(today(b))+5*86400000))}/></label>
          <button>{t("批准并报价","Approve & issue")}</button>
        </Form>}
        {buyer&&q.status==="quoted"&&<Form ctx={ctx} op="accept" values={{ref:q.ref}}>
          <button disabled={q.expiry<today(b)}>{t("接受报价并下单","Accept & order")}</button>
        </Form>}
        {q.convertedOrderId&&<b>{q.convertedOrderId}</b>}
      </article>)}
    </section>
    <section className="panel">
      <h2>{buyer?t("我的订单","My orders"):t("销售订单","Sales orders")} · {orders.length}</h2>
      {!orders.length&&<p>{t("暂无订单","No orders yet")}</p>}
      {orders.map(o=><article className="record" key={o.ref}>
        <div className="line"><b>{o.ref}</b><span className="pill">{state(o.status)}</span></div>
        <p>{o.day} · {o.quote||t("购物车","Cart")} {!buyer&&o.buyer}</p>
        {o.lines.map(l=><div key={l.id}>{find(l.id).title[lang]} · {l.quantity} × {money(l.unit,o.currency)}</div>)}
        <h3>{money(o.total,o.currency)}</h3>
        {o.status==="reserved"&&<div className="actions">
          {!buyer&&<Form ctx={ctx} op="dispatch" values={{ref:o.ref}}><button>{t("确认发货","Dispatch")}</button></Form>}
          <Form ctx={ctx} op="cancel" values={{ref:o.ref}}><button className="muted">{t("取消并释放库存","Cancel & release stock")}</button></Form>
        </div>}
      </article>)}
    </section>
  </div></>
}

export function Stock({ctx}){
  const {t,b,lang}=ctx
  return <div className="grid duo">
    <section className="panel">
      <h2>{t("仓库库存","Warehouse stock")} · {b.id.toUpperCase()}-01</h2>
      <table><thead><tr><th>SKU</th><th>{t("在库","On hand")}</th><th>{t("预留","Held")}</th><th>{t("可售","Available")}</th></tr></thead>
        <tbody>{offered(b).map(p=><tr key={p.id}><td>{p.sku}</td><td>{b.stock[p.id].physical}</td><td>{b.stock[p.id].held}</td><td><b>{listing(b,p.id).available}</b></td></tr>)}</tbody>
      </table>
    </section>
    <section className="panel">
      <h2>{t("采购入库","Purchase receipt")}</h2>
      <Form ctx={ctx} op="receive" values={{currency:b.currency}} className="stack">
        <label>{t("产品","Product")}<select name="id">{offered(b).map(p=><option value={p.id} key={p.id}>{p.sku} · {p.title[lang]}</option>)}</select></label>
        <label>{t("收货单号","Receipt reference")}<input name="ref" required maxLength="36" defaultValue={"GR-"+(1001+b.purchases.length)}/></label>
        <div className="actions">
          <label>{t("数量","Quantity")}<input type="number" name="quantity" required min="1" max="9999" defaultValue="1"/></label>
          <label>{t("单价","Cost per unit")} · {b.currency}<input type="number" name="amount" required step=".01" min=".01"/></label>
          <button>{t("确认入库","Receive")}</button>
        </div>
      </Form>
      {b.purchases.map(p=><div key={p.ref} className="line">{p.ref} · {products.find(v=>v.id===p.id).sku} × {p.quantity}<b>{money(p.quantity*p.unit,b.currency)}</b></div>)}
    </section>
  </div>
}

export function Desk({ctx}){
  const {work,b,t,view,lang,role,link}=ctx
  const events=work.events.filter(e=>e.branch===b.id).slice(0,6)
  const stats=[
    [t("待报价","Open requests"),b.quotes.filter(q=>q.status==="reviewing").length],
    [t("待发货","Awaiting dispatch"),b.orders.filter(o=>o.status==="reserved").length],
    [t("可售库存","Available units"),offered(b).reduce((n,p)=>n+listing(b,p.id).available,0)],
    [t("订单金额","Order value"),money(b.orders.reduce((n,o)=>n+(o.status==="cancelled"?0:o.total),0),b.currency)]
  ]
  return <>
    {role==="staff"&&<div className="tabs">{["ops","stock"].map(id=><a className={id===view?"selected":""} href={link(id)} key={id}>{id==="ops"?t("销售与报价","Sales & quotes"):t("库存与采购","Stock & purchases")}</a>)}</div>}
    {view==="prices"?<Prices ctx={ctx}/>:<>
      {role==="central"&&<SitePicker ctx={ctx} view={view}/>}
      <div className="stats">{stats.map(([label,value])=><section className="panel" key={label}><small>{label}</small><h2>{value}</h2></section>)}</div>
      {view==="ops"?<Orders ctx={ctx}/>:<Stock ctx={ctx}/>}
      {events.length>0&&<section className="panel history"><h2>{t("近期操作","Recent activity")}</h2>
        {events.map(e=><div key={e.revision} className="line">
          <time>{new Date(e.time).toLocaleString(lang,{timeZone:b.zone})}</time>
          <b>{e.op} · {e.ref}</b><span>{e.actor}</span></div>)}</section>}
    </>}
  </>
}

function Prices({ctx}){
  const {work,lang,link,t,query}=ctx
  const p=products.find(p=>p.id===query.id)||offered(ctx.b)[0]
  return <section className="panel">
    <div className="line"><h2>{p.sku} · {p.title[lang]}</h2>
      <div className="actions">{products.map(v=><a key={v.id} className={p===v?"selected":""} href={link("prices",{id:v.id})}>{v.sku}</a>)}</div>
    </div>
    <p>{t("各分支独立定价。留空时仅接受询价。","Set each price independently. Leave blank for quote only.")}</p>
    {Object.values(work.branches).filter(branch=>Object.hasOwn(branch.stock,p.id)).map(branch=>{
      const s=branch.stock[p.id]
      return <Form className="price" key={branch.id} ctx={ctx} op="price" values={{target:branch.id,id:p.id,currency:branch.currency}}>
        <div><b>{branch.name}</b><br/><small>{branch.active?t("可售","Available")+" "+listing(branch,p.id).available:t("筹备中","Planning only")}</small></div>
        <label>{branch.currency}<input type="number" step=".01" min=".01" name="amount" defaultValue={s.price===null?"":(s.price/100).toFixed(2)}/></label>
        <label>{t("有效期至","Valid until")}<input type="date" name="expiry" defaultValue={s.expiry||""}/></label>
        <button>{t("保存","Save")}</button>
      </Form>
    })}
  </section>
}
