"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { customerPath, type Listing } from "@/lib/customers/shenzhen-scope";
import s from "./customers.module.css";

export default function Directory({initial,businesses,portal=false}:{portal?:boolean;initial:Listing; businesses:{id:string;name:string}[]}) {
  const [list,setList]=useState(initial);
  const [filter,setFilter]=useState("all");
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [applied,setApplied]=useState({q:"",category:""});
  const form=useRef<HTMLFormElement>(null);
  async function load(target:string,page=1,repeat=false) {
    if (busy || !form.current) return;
    const fields=new FormData(form.current);
    const query=repeat?applied:{q:String(fields.get("q")||""),category:String(fields.get("category")||"")};
    setBusy(true);
    setFailed(false);
    try {
      const response=await fetch(customerPath+"/update"+(portal?"?portal=1":""),{method:"POST",cache:"no-store",redirect:"error",
        signal:AbortSignal.timeout(12000),body:new URLSearchParams({op:"search",...query,filter:target,page:String(page)})});
      if (!response.ok) throw Error();
      const data=await response.json();
      if (!Array.isArray(data.rows)) throw Error();
      setList(data);
      setFilter(target);
      setApplied(query);
    } catch {setFailed(true);}
    finally {setBusy(false);}
  }
  const metrics=[
    ["all","Active customers",list.total],["follow","Follow-ups",list.follow],
    ["open","Open quotes",list.open],["archived","Archived",list.archived],
  ] as const;
  return <>
    <div className={s.metrics}>
      {metrics.map(([key,label,count])=><button key={key} type="button" aria-pressed={filter===key} disabled={busy}
        onClick={()=>load(key)}><span>{label}</span><strong>{count}</strong>
        {key==="follow" && list.overdue>0 && <small>{list.overdue} overdue</small>}</button>)}
    </div>
    <section className={s.panel} aria-busy={busy}>
      <form method="post" ref={form} className={s.search} onSubmit={event=>{event.preventDefault();void load(filter);}}>
        <input type="search" name="q" maxLength={100} aria-label="Search customers" placeholder="Search by name, company, email or phone"/>
        <select name="category" aria-label="Business category"><option value="">All businesses</option>
          {businesses.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <button disabled={busy}>{busy?"Searching…":"Search"}</button>
        <button type="button" className={s.secondary} disabled={busy} onClick={()=>{form.current?.reset(); void load("all");}}>Reset</button>
      </form>
      {failed && <p role="alert" className={s.error}>Search unavailable. Refresh the page to check your session.</p>}
      {!failed && <>
        <div className={s.result} aria-live="polite">{list.matches} {list.matches===1?"customer":"customers"} · {metrics.find(m=>m[0]===filter)?.[1]}</div>
        {list.rows.map(c=><a key={c.id} className={s.row} href={customerPath+"?id="+c.id+(portal?"&portal=1":"")}>
          <span aria-hidden="true" className={s.initial}>{Array.from(c.name)[0]?.toUpperCase()}</span>
          <div><h3>{c.name}</h3><p>{[c.company,c.business].filter(Boolean).join(" · ")||"Individual"}</p>
            <p>{c.contact}</p></div>
          <div>{c.archived?<span className={s.pill}>Archived</span>:<>
            {c.follow && <strong className={c.follow<list.today?s.overdue:""}>{c.follow<list.today?"Overdue":c.follow===list.today?"Today":"Follow up"} · {c.follow}</strong>}
            <p>{c.open?c.open+" open quotation"+(c.open===1?"":"s"):c.linked?"SEN account linked":"Shenzhen contact"}</p></>}</div>
          <span className={s.back}>Open profile →</span>
        </a>)}
        {!list.matches && <div className={s.empty}>
          <h3>{list.total+list.archived===0?"Add your first Shenzhen customer":"No matching customers"}</h3>
          <p>{list.total+list.archived===0?"Create a branch contact or select an existing customer in SEN Users.":"Try a different filter or search term."}</p>
          {!list.total && <Link className={s.link} href="/admin/users?role=customer">Find a customer in Users →</Link>}
        </div>}
        {list.pages>1 && <div className={s.bar}>
          <button disabled={busy||list.page<=1} onClick={()=>load(filter,list.page-1,true)}>Previous</button>
          <span>Page {list.page} of {list.pages}</span>
          <button disabled={busy||list.page===list.pages} onClick={()=>load(filter,list.page+1,true)}>Next</button>
        </div>}
      </>}
    </section>
  </>;
}
