import { check, membership, record } from "./operations.mjs"
import { offered, listing } from "./catalog.mjs"

const types={client:"CUS",site:"WEB",product:"SKU"}
const authorized=(work,id)=>membership(work,id)==="central"
export function directory(work,kind) {
  check(Object.hasOwn(types,kind))
  const sites=Object.values(work.branches).filter(b=>authorized(work,b.id))
  check(sites.length,"denied")
  return sites.flatMap(b=>{
    const base={site:b.id,label:b.name,country:b.country,industry:b.industry,currency:b.currency}
    if(kind==="site")return [{...base,id:b.code,name:b.name,clients:Object.keys(b.clients).length,products:offered(b).length}]
    if(kind==="client")return Object.values(b.clients).map(c=>({...base,id:c.id,number:c.number,name:c.email}))
    return offered(b).map(p=>({...base,id:b.code+"-"+p.sku,sku:p.sku,product:p.id,name:p.title.en,...listing(b,p.id)}))
  })
}

function allowedLinks(work,kind,rows) {
  const visible=new Set(rows.map(r=>r.id))
  return work.links.filter(g=>g.active && g.kind===kind && g.members.every(id=>visible.has(id)))
}
export function overview(work,kind){
  const rows=directory(work,kind)
  const groups=allowedLinks(work,kind,rows)
  for (const r of rows){
    r.group=groups.find(g=>g.members.includes(r.id))?.id
    const b=work.branches[r.site]
    const orders=b.orders.filter(o=>o.status!=="cancelled"&&(kind!=="client"||o.buyer===r.id))
    const selected=kind==="product"?orders.filter(o=>o.lines.some(l=>l.id===r.product)):orders
    r.orders=selected.length
    r.amount=selected.reduce((n,o)=>n+(kind!=="product"?o.total:o.lines.filter(l=>l.id===r.product).reduce((a,l)=>a+l.quantity*l.unit,0)),0)
  }
  return {rows,groups}
}
export function propose(work,kind,left,right){
  const rows=directory(work,kind)
  check(left!==right&&[left,right].every(id=>rows.some(r=>r.id===id)),"denied")
  const previous=work.links.filter(g=>g.active&&g.kind===kind&&g.members.some(id=>id===left||id===right))
  check(!previous.some(g=>g.members.includes(left)&&g.members.includes(right)),"duplicate")
  const members=[...new Set([left,right,...previous.flatMap(g=>g.members)])]
  const selected=rows.filter(r=>members.includes(r.id))
  check(selected.length===members.length,"denied")
  if(kind==="product")check(new Set(selected.map(r=>r.product)).size===1,"different")
  return {previous,members,selected}
}
export function manageLinks(work,f){
  check(authorized(work,f.branch),"denied")
  check(Number(f.revision)===work.revision,"stale")
  check(typeof f.reason==="string"&&f.reason.trim().length>=3&&f.reason.length<=140&&f.confirm==="yes")
  const {kind}=f
  if(f.op==="link"){
    const {previous,members}=propose(work,kind,f.left,f.right)
    const id="SEN-"+types[kind]+"-"+String(work.links.length+1).padStart(5,"0")
    for(const g of previous)g.active=false
    work.links.push({kind,id,members,active:true,prior:previous.map(g=>g.id),reason:f.reason.trim(),actor:work.actor,at:new Date().toISOString()})
    record(work,f.branch,"link",id)
  }else{
    check(f.op==="unlink")
    const g=allowedLinks(work,kind,directory(work,kind)).find(g=>g.id===f.group)
    check(g,"denied")
    g.active=false
    g.undone={actor:work.actor,reason:f.reason.trim(),at:new Date().toISOString()}
    for(const prior of work.links)if(g.prior.includes(prior.id))prior.active=true
    record(work,f.branch,"unlink",g.id)
  }
}
