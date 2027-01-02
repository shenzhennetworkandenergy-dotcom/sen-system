import { enabled } from "@/lib/shenzhen/server";
import { desk } from "@/lib/shenzhen/model";
import { connected, productionPortal, workspace } from "@/lib/waqia/connected.mjs";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { DashboardShell } from "@/components/dashboard/Shell";
import { customerPath, money, uuid, type Listing, type Detail, type Contact, type Quote } from "@/lib/customers/shenzhen-scope";
import { businessOptions, selectedCustomer, shenzhenContext } from "@/lib/customers/shenzhen-server";
import { listContacts, detail, linkedContactId, RegisterError } from "@/lib/customers/shenzhen-register";
import { quotationStatusMeta, canTransitionQuotation } from "@/lib/quotations/workflow";
import Directory from "./Directory";
import s from "./customers.module.css";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export const metadata={robots:{index:false,follow:false},referrer:"same-origin" as const};

const updatePath=(portal:boolean)=>customerPath+"/update"+(portal?"?portal=1":"");
const path=(id:string,portal=false)=>customerPath+"?id="+id+(portal?"&portal=1":"");
const stamp=(at:string)=>new Date(at).toLocaleString("en-GB",{timeZone:"Asia/Shanghai",dateStyle:"medium",timeStyle:"short"});
const messages:Record<string,string>={
  create:"Customer added to Shenzhen.", contact:"Contact saved.", note:"Note saved.", complete:"Follow-up completed.",
  archive:"Archived in Shenzhen. The SEN account is unchanged.",restore:"Customer restored.",
  quote:"Quotation recorded for review.",approve:"Quotation approved.",issue:"Marked as issued. No message was sent.",
  accept:"Customer acceptance recorded.",decline:"Customer response recorded.", reject:"Quotation rejected.",
  order:"Order reference saved. Stock and accounts are unchanged.",
};
const errors:Record<string,string>={
  stale:"Another administrator saved a change. Review the latest information and try again.",
  duplicate:"That account, contact or order reference is already recorded. Check active and archived records.",
  price:"Use a positive CNY amount with at most two decimal places.",date:"Choose a valid date from today onwards in Shenzhen.",
  contact:"Enter a valid email or phone number.",invalid:"Check the required fields and try again.",
  expired:"This quotation has expired in Shenzhen.",unavailable:"Could not confirm the change. Reload before trying again.",
};
type Businesses={id:string;name:string}[];
type Draft={id:string;name:string;company:string;phone:string;email:string};
type Params=Record<string,string|string[]|undefined>;

export default async function Customers({searchParams}:{searchParams:Promise<Params>}) {
  const ctx=await shenzhenContext();
  const params=await searchParams;
  if (Object.values(params).some(Array.isArray) || Object.keys(params).some(k=>!["id","new","sen","saved","error","offset","portal"].includes(k))) notFound();
  const {id,sen,saved,error,offset}=params as Record<string,string>;
  const creating=params.new==="1";
  const portal=params.portal==="1";
  if(params.portal!==undefined && (!portal || !productionPortal(process.env) || creating || sen)) notFound();
  const directory=portal?workspace():ctx.directory;
  const home=customerPath+(portal?"?portal=1":"");
  if ((id && (!uuid.test(id)||creating)) || (sen && (!creating||!uuid.test(sen)))) notFound();
  const businesses=await businessOptions().catch(()=>null);
  let details:Detail|undefined, listing:Listing|undefined, selected:Draft|null=null;
  let unavailable=false;
  let existing:string|undefined;
  try {
    if (sen) selected=await selectedCustomer(sen);
    if (selected) existing=linkedContactId(directory,ctx.session,selected.id);
    if (id) details=detail(directory,ctx.session,id,Number(offset||0));
    if (!creating && !id) listing=listContacts(directory,ctx.session,{});
  } catch (err) {
    if (err instanceof RegisterError) notFound();
    unavailable=true;
  }
  if (existing) redirect(path(existing));
  if (sen && !selected && !unavailable) notFound();
  const content=unavailable ?
    <div className={s.panel} role="alert">Shenzhen records are temporarily unavailable. <a className={s.link} href={home}>Try again</a></div>
    : details ? <Profile portal={portal} data={details} businesses={businesses} offset={Number(offset||0)}/>
    : listing ? <Directory portal={portal} initial={listing} businesses={businesses??[]}/>
    : <section className={s.panel}>
        <h2>Add a Shenzhen customer</h2>
        {selected?<p>Link the selected SEN customer to Shenzhen. Review the branch contact details before saving.</p>:
          <p>For an existing SEN account, <Link className={s.link} href="/admin/users?role=customer">find the customer in Users</Link> and choose Add to Shenzhen.</p>}
        <ContactForm selected={selected} businesses={businesses}/>
      </section>;

  return <DashboardShell admin title="Shenzhen Customers" subtitle="SEN headquarters / China / Shenzhen"
    headingActions={<a className={s.back} href="/admin">← Admin Overview</a>}>
    <div className={s.desk}>
      <section className={s.scope}>
        <div className={s.bar}>
          <div><small>CHINA OFFICE · CNY</small><h2>{portal?"Shenzhen Waqia · Website customers":"Shenzhen Waqia"}</h2></div>
          <div className={s.actions}>
            {productionPortal(process.env) && <a className={s.add} href={customerPath+(portal?"":"?portal=1")}>{portal?"Office contacts":"Website customers"}</a>}
            {enabled() && <a className={s.add} href={desk}>RMB documents</a>}
            {connected(process.env) && <a className={s.add} href={customerPath+"/prices"}>RMB &amp; USD pricing</a>}
            {ctx.local && <span className={s.preview}>Local preview · Sample data</span>}
            {creating||id?<a className={s.add} href={home}>← All customers</a>:portal?null:<a className={s.add} href={customerPath+"?new=1"}>+ Add customer</a>}
          </div>
        </div>
      </section>
      {error && Object.hasOwn(errors,error) && <p role="alert" className={s.error}>{errors[error]}</p>}
      {!error && saved && Object.hasOwn(messages,saved) && <p role="status" className={s.success}>{messages[saved]}</p>}
      {!businesses && <p className={s.error}>Business categories are unavailable. Existing assignments are preserved.</p>}
      {content}
    </div>
  </DashboardShell>;
}

function Identity({c}:{c:Contact}){
  return <><input type="hidden" name="id" value={c.id}/><input type="hidden" name="revision" value={c.revision}/></>;
}
function ContactForm({c,selected,businesses,portal=false}:{portal?:boolean;c?:Contact;selected?:Draft|null;businesses:Businesses|null}) {
  const initial=c??selected;
  return <form method="post" action={updatePath(portal)} className={c?"":s.newForm}>
    <input type="hidden" name="op" value={c?"contact":"create"}/>
    {c && <Identity c={c}/>}
    {selected && <input type="hidden" name="senId" value={selected.id}/>}
    <label>Contact name<input name="name" required maxLength={100} defaultValue={initial?.name}/></label>
    <label>Company<input name="company" maxLength={140} defaultValue={initial?.company}/></label>
    <label>Email<input name="email" type="email" maxLength={200} defaultValue={initial?.email}/></label>
    <label>Phone<input name="phone" type="tel" placeholder="+86" maxLength={32} defaultValue={initial?.phone}/></label>
    <label>Business category<select name="category" defaultValue={c?.category||""}>
      <option value="">Unassigned</option>
      {c?.category && !businesses?.some(b=>b.id===c.category) && <option value={c.category}>{c.business}</option>}
      {businesses?.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <p>Enter an email or phone number. Changes apply only to this Shenzhen contact.</p>
    <div className={s.actions}><button>{c?"Save contact":selected?"Link to Shenzhen":"Add customer"}</button>
      {!c && <a className={s.back} href={customerPath}>Cancel</a>}</div>
  </form>;
}

function Profile({data,businesses,offset,portal}:{portal:boolean;data:Detail;businesses:Businesses|null;offset:number}) {
  const {contact:c,quotes,today,history,more}=data;
  return <div className={s.columns}>
    <div>
      <section className={s.panel}>
        <div className={s.bar}><h2>{c.name}</h2><span className={s.pill}>{c.archived?"Archived":"Active"}</span></div>
        <p>{[c.company,c.business].filter(Boolean).join(" · ")}</p>
        {c.sen_id && <a href={"/admin/users/"+c.sen_id} className={s.link}>View linked SEN account →</a>}
        {c.email && <p><a href={"mailto:"+encodeURIComponent(c.email).replace("%40","@")} className={s.link}>{c.email}</a></p>}
        {c.phone && <p><a href={"tel:"+c.phone} className={s.link}>{c.phone}</a></p>}
        {enabled() && <div className={s.actions}>
          {!c.archived && <><a className={s.link} href={desk+"?new=quote&customer="+(portal?"stock:":"main:")+c.id}>Create RMB Quotation</a>
          <a className={s.link} href={desk+"?new=sale&customer="+(portal?"stock:":"main:")+c.id}>Create RMB Sale</a></>}
          <a className={s.link} href={desk+"?customer="+(portal?"stock:":"main:")+c.id}>RMB history</a>
        </div>}
        {!c.archived && <details><summary>Edit contact</summary><ContactForm portal={portal} c={c} businesses={businesses}/></details>}
        <details><summary>{c.archived?"Restore customer":"Archive customer"}</summary>
          <p>Only this Shenzhen record will change. The customer’s SEN login stays unchanged.</p>
          <form action={updatePath(portal)} method="post"><Identity c={c}/>
            <button name="op" className={s.secondary} value={c.archived?"restore":"archive"}>{c.archived?"Confirm restore":"Confirm archive"}</button>
          </form>
        </details>
      </section>
      {!c.archived && <section className={s.panel}>
        <h2>Follow-up</h2>
        {c.follow && <form action={updatePath(portal)} method="post"><Identity c={c}/>
          <b className={c.follow<today?s.overdue:""}>Due {c.follow}</b>
          <button name="op" value="complete" className={s.secondary}>Mark complete</button></form>}
        <form action={updatePath(portal)} method="post"><Identity c={c}/>
          <label>Internal note<textarea name="note" rows={4} maxLength={1200} required/></label>
          <label>Next follow-up · optional<input type="date" name="follow" min={today}/></label>
          <button name="op" value="note">Save note</button>
        </form>
      </section>}
    </div>
    <div>
      <section className={s.panel}>
        <h2>Quotations · {quotes.length}</h2>
        {!c.archived && <details><summary>+ New quotation</summary>
          <p>Track a CNY quotation here. Send it to the customer separately.</p>
          <form action={updatePath(portal)} method="post"><Identity c={c}/>
            <label>Product or service<input name="product" required maxLength={160}/></label>
            <div className={s.pair}>
              <label>Quantity<input name="quantity" required type="number" defaultValue="1" min="1" max="100000"/></label>
              <label>Unit price · CNY<input name="price" type="number" required min="0.01" max="99999999.99" step="0.01"/></label>
            </div>
            <label>Valid through<input type="date" name="expires" required min={today}/></label>
            <button name="op" value="quote">Save for review</button>
          </form>
        </details>}
        {!quotes.length && <p>No quotations recorded.</p>}
        {quotes.map(q=><Quotation portal={portal} key={q.id} c={c} q={q} today={today}/>)}
      </section>
      <section className={s.panel}>
        <h2>Activity · Shenzhen time</h2>
        {history.map((entry,i)=><article key={entry.at+i}>
          <b>{entry.actor_name}</b><p>{stamp(entry.at)}</p>
          <div className={s.note}>{entry.message}</div>
        </article>)}
        <div className={s.bar}>
          {offset>0 && <a className={s.link} href={path(c.id,portal)+"&offset="+Math.max(0,offset-20)}>Newer activity</a>}
          {more && <a className={s.link} href={path(c.id,portal)+"&offset="+(offset+20)}>Older activity</a>}
        </div>
      </section>
    </div>
  </div>;
}

function Quotation({c,q,today,portal}:{portal:boolean;c:Contact;q:Quote;today:string}){
  const expired=q.expires<today && ["approved","quoted","reviewing"].includes(q.state);
  const steps=[
    ["approve","Approve"],["issue","Mark as issued"],["accept","Record acceptance"],
    ["decline","Record decline"],["reject","Reject"],
  ] as const;
  return <article>
    <div className={s.bar}><b>{q.id.startsWith("SZ-OR-")?"Order request · ":""}{q.id}</b>
      <span className={s.pill}>{expired?"Expired":quotationStatusMeta[q.state].label}</span></div>
    <h3>{q.product}</h3>
    <p>{q.quantity} × {money(q.unit)} · Valid through {q.expires}</p>
    <strong>{money(q.unit*q.quantity)}</strong>
    {q.order_ref && <p>Order reference · {q.order_ref}</p>}
    {!c.archived && !q.order_ref && !expired && <form method="post" action={updatePath(portal)}>
      <Identity c={c}/><input type="hidden" name="ref" value={q.id}/>
      {q.state==="accepted" ? <>
        <label>Existing order reference<input name="orderRef" required maxLength={60}/></label>
        <p>Link a reference only. This does not post a sale or change stock.</p>
        <button name="op" value="order">Record reference</button>
      </> : <div className={s.actions}>{steps.filter(([key])=>
        canTransitionQuotation(q.state,key,q.expires,today)).map(([key,label])=>
          <button name="op" value={key} key={key} className={key==="reject" || key==="decline"?s.secondary:""}>{label}</button>)}</div>}
    </form>}
  </article>;
}
