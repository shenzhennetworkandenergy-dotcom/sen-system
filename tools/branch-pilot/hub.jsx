import { markets, offered, money } from "./catalog.mjs"
import { membership } from "./operations.mjs"
import { overview, propose } from "./directory.mjs"
import { styleChanged } from "./sites.mjs"
import { editable } from "../../lib/waqia/model.mjs"
import { categories } from "./catalog.mjs"
import { Form, Picture } from "./forms"

export const hubLink=(ctx,view,id=ctx.b.id)=>ctx.link(view,{branch:id,lang:ctx.lang,locale:ctx.lang})
export function Navigation({ctx}){
  const {view,t,role,b}=ctx
  const nav=[
    ["sites",t("站点中心","Sites")],["directory",t("联合管理","Linked records")],
    ["ops",t("销售与报价","Sales & quotes")],["stock",t("库存与采购","Stock & purchases")],
    ["prices",t("产品录入","Product Entry")],["website",t("网站管理","Public Website")]
  ]
  return <nav className="tabs hubnav">{nav.filter(([id])=>role==="central"||id==="website"||id==="sites").map(([id,title])=>
    <a key={id} className={view===id?"selected":""} href={hubLink(ctx,id,!b.active&&["ops","stock","prices"].includes(id)?"sz":b.id)}>{title}</a>)}</nav>
}

export function Sites({ctx}){
  const {work,query,view,role,t,link}=ctx
  const publicView=view==="shops"
  const list=Object.values(work.branches).filter(m=>publicView?m.active:
    ["central","editor"].includes(membership(work,m.id))).sort((a,b)=>Number(b.active)-Number(a.active)||markets.findIndex(m=>m.country===a.country)-markets.findIndex(m=>m.country===b.country))
  const countries=[...new Map(list.map(m=>[m.country,m.countryName]))]
  const shown=list.filter(m=>!query.country||query.country===m.country)
  return <div className="hub">
    <div className="country-list">
      <a href={link(view)} className={!query.country?"on":""}>{t("全部国家","All countries")} · {countries.length}</a>
      {countries.map(([code,name])=><a key={code} className={code===query.country?"on":""} href={link(view,{country:code})}>{name} <span>{list.filter(m=>m.country===code).length}</span></a>)}
    </div>
    <div className="sectionbar">
      <h2>{shown.length} {t("个网站","websites")} · {new Set(shown.map(b=>b.business)).size} {t("个业务部门","businesses")}</h2>
      <small>{publicView?t("登录仅对当前网站有效","Customers sign in separately on each website"):t("按国家、业务和站点管理","Country / Business / Website")}</small>
    </div>
    <div className="site-grid">{shown.map(m=>{
      const privileged=!publicView&&role==="central"
      const design=m.site.design.published
      const stage=!publicView&&(styleChanged(m.site)||editable(m.site,categories).changed)
      return <article key={m.id} className="site-card" style={{"--tone":design.color}}>
        <div className="site-cover"><Picture src={m.id==="sz"?"/waqia/assets/wireless.webp":design.backdrop}/>
          <span>{m.countryName} · {m.currency}</span></div>
        <div className="site-info"><div className="line"><small>{m.industry}</small>
          {!publicView&&<em>{stage?t("有草稿","Draft"):m.active?t("本地","Local"):t("筹备中","Planning")}</em>}</div>
          <h2>{m.name}</h2><code>{m.code}</code>
          {privileged&&<div className="site-numbers">
            <span><b>{Object.keys(m.clients).length}</b> {t("客户",Object.keys(m.clients).length===1?"Customer":"Customers")}</span>
            <span><b>{offered(m).length}</b> {t("产品","Products")}</span>
            <span><b>{m.orders.length}</b> {t("订单",m.orders.length===1?"Order":"Orders")}</span>
          </div>}
          <div className="site-actions">
            <a href={hubLink(ctx,"home",m.id)}>{t("访问网站","View site")} ↗</a>
            {publicView?<a href={hubLink(ctx,"login",m.id)}>{t("登录","Sign in")}</a>:<>
              {privileged&&m.active&&<a href={hubLink(ctx,"ops",m.id)}>{t("订单","Orders")}</a>}
              <a className="primary" href={hubLink(ctx,"website",m.id)}>{t("编辑网站","Customize")}</a>
            </>}
          </div>
        </div>
      </article>
    })}</div>
  </div>
}

export function SitePicker({ctx,view}){
  const {work,b,role,t,lang,locale}=ctx
  const allowed=markets.filter(m=>membership(work,m.id)===role&&(view==="website"||m.active))
  return <form className="site-picker" method="get" action="/">
    <input type="hidden" name="view" value={view}/><input type="hidden" name="lang" value={lang}/><input type="hidden" name="locale" value={locale}/>
    <select aria-label={t("切换网站","Website")} name="branch" defaultValue={b.id}>
      {[...new Set(allowed.map(m=>m.countryName))].map(country=><optgroup key={country} label={country}>
        {allowed.filter(m=>m.countryName===country).map(m=><option key={m.id} value={m.id}>{m.industry} · {m.name} / {m.code}</option>)}
      </optgroup>)}
    </select>
    <button>{t("切换网站","Switch site")}</button>
  </form>
}

function Summary({rows,t}){
  const totals=new Map()
  for(const row of rows)totals.set(row.currency,(totals.get(row.currency)||0)+row.amount)
  return <div className="summary">{[...totals].map(([c,n])=><b key={c}>{money(n,c)}</b>)}<small>{t("订单金额，不含已取消订单","Order value, excluding cancellations")}</small></div>
}

function Confirm({ctx,kind,values,op}){
  const {t}=ctx
  return <Form ctx={ctx} op={op} values={{kind,...values}} className="confirm">
    <label>{t("操作原因","Reason for this change")}<input name="reason" required minLength="3" maxLength="140"/></label>
    <label className="check"><input type="checkbox" required name="confirm" value="yes"/>
      {t("已核对来源和编号","I verified the sources and IDs")}</label>
    <button>{op==="link"?t("确认关联","Confirm link"):t("撤销关联","Undo link")}</button>
  </Form>
}

export function Directory({ctx}){
  const {t,query,work,link,lang,b}=ctx
  const kinds=[["client",t("客户","Customers")],["site",t("网站","Websites")],["product",t("产品","Products")]]
  const kind=kinds.some(([k])=>k===query.kind)?query.kind:"client"
  const {rows,groups}=overview(work,kind)
  const {left,right}=query
  let selected,error
  if(left||right){
    try{selected=propose(work,kind,left,right).selected}
    catch(e){error=e.message==="different"?t("只能关联相同的主产品。","Choose listings of the same catalogue item."):t("请核对两个不同且未关联的编号。","Choose two distinct records that are not already linked.")}
  }
  const term=(query.term||"").trim().toLowerCase()
  const filtered=rows.filter(r=>[r.name,r.label,r.country,r.id,r.group,r.number].join(" ").toLowerCase().includes(term))
  const option=r=>r.name+" · "+r.label+" / "+r.id
  return <>
    <div className="sectionbar">
      <div className="switch">{kinds.map(([key,name])=><a key={key} className={key===kind?"selected":""} href={link("directory",{kind:key})}>{name}</a>)}</div>
      <small>{rows.length} {t("条原始记录","source records")} · {groups.length} {t("个关联组",groups.length===1?"linked group":"linked groups")}</small>
    </div>
    <section className="panel merge">
      <h2>{t("总部汇总视图","Consolidated view for headquarters")}</h2>
      <p>{t("关联只影响总部视图。各网站的登录、数据、库存、价格和权限保持独立。","Link records for a shared view at headquarters. Each site keeps its own login, data, prices, stock and permissions.")}</p>
      {error&&<p className="alert">{error}</p>}
      {selected?<div className="review">
        <b>{t("请核对以下记录","Review these records")}</b>
        {selected.map(r=><p key={r.id}>{option(r)}</p>)}<Summary rows={selected} t={t}/>
        <Confirm ctx={ctx} kind={kind} op="link" values={{left,right}}/>
        <a href={link("directory",{kind})}>{t("返回","Back")}</a>
      </div>:<form className="combine" method="get" action="/">
        <input type="hidden" name="view" value="directory"/><input type="hidden" name="kind" value={kind}/>
        <input type="hidden" name="branch" value={b.id}/><input type="hidden" name="lang" value={lang}/>
        {["left","right"].map((key,i)=><label key={key}>{i?t("第二条记录","Second record"):t("第一条记录","First record")}
          <select name={key} required defaultValue=""><option value="" disabled>{t("选择记录","Choose a record")}</option>
            {rows.map(r=><option key={r.id} value={r.id}>{option(r)}</option>)}</select></label>)}
        <button>{t("预览关联","Review link")}</button>
      </form>}
      {groups.map(g=>{
        const members=rows.filter(r=>g.members.includes(r.id))
        return <article className="review" key={g.id}>
          <h3>{g.id}</h3>
          {members.map(r=><div className="line" key={r.id}><span>{option(r)}</span>
            <b>{r.orders} {t("订单",r.orders===1?"order":"orders")} · {money(r.amount,r.currency)}</b></div>)}
          <Summary rows={members} t={t}/>
          <small>{g.actor} · {g.at.slice(0,10)} · {g.reason}</small>
          <details><summary>{t("撤销关联","Undo link")}</summary><Confirm ctx={ctx} kind={kind} op="unlink" values={{group:g.id}}/></details>
        </article>
      })}
    </section>
    <section className="panel registry">
      <div className="sectionbar"><h2>{t("原始记录","Source records")}</h2>
        <form className="site-picker" method="get" action="/">
          <input type="hidden" name="view" value="directory"/><input type="hidden" name="kind" value={kind}/>
          <input type="hidden" name="lang" value={lang}/><input type="hidden" name="branch" value={b.id}/>
          <input name="term" aria-label="Search" defaultValue={term} placeholder={t("输入编号或名称","Search ID or name")}/><button>{t("搜索","Search")}</button>
        </form></div>
      {filtered.map(r=><div className="registry-row" key={r.id}>
        <span><b>{r.name}</b><br/><code>{r.id}</code></span>
        <span>{r.country} · {r.label}<br/><small>{r.industry}</small></span>
        <span>{kind==="product"?(r.price?money(r.price,r.currency):t("仅询价","Quote only")):r.orders+" "+t("订单",r.orders===1?"order":"orders")}<br/><small>
          {kind==="site"?r.clients+" "+t("客户","clients")+" · "+r.products+" "+t("产品","products"):kind==="client"?money(r.amount,r.currency):r.available+" "+t("可售","available")}</small></span>
        <span>{r.number&&<><code>{r.number}</code><br/></>}{r.group||"—"}</span>
      </div>)}
      {!filtered.length&&<p>{t("没有匹配的记录","No matching records")}</p>}
      <details><summary>{t("关联历史","Link history")}</summary>
        {work.links.filter(g=>g.kind===kind&&g.members.every(id=>rows.some(r=>r.id===id))).map(g=>
          <p key={g.id}>{g.id} · {g.at} · {g.actor} · {g.reason} · {g.members.join(" + ")}{g.undone&&" / "+g.undone.at+" · "+g.undone.actor+" · "+g.undone.reason}</p>)}
      </details>
    </section>
  </>
}
