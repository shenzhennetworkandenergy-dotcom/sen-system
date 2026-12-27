import assert from "node:assert/strict"
import test from "node:test"
import {current,open,submit,close} from "./session.mjs"
import {createWorkspace,membership,transact,buyerRecords} from "./operations.mjs"
import {directory,overview,manageLinks,propose} from "./directory.mjs"
import {sandboxDatabase} from "./database.mjs"
import {editSite} from "./website.mjs"
import {offered} from "./catalog.mjs"

const mail="buyer@example.test"
const hq=()=>({...createWorkspace(),actor:"hq@example.test"})
async function sign(key,branch,email=mail){
  await submit(key,{op:"mail",email,branch})
  const code=current(key).mail.code
  await submit(key,{op:"verify",code,branch})
}
test("verified email creates separate customer numbers and a single-site session",async()=>{
  const a=open(),b=open()
  try{
    await submit(a,{op:"mail",branch:"sz",email:mail})
    const code=current(a).mail.code
    await assert.rejects(submit(a,{op:"verify",branch:"sz-med",code}),/code/)
    assert.equal(current(b).mail,null)
    await submit(a,{op:"verify",branch:"sz",code})
    assert.equal(membership(current(a),"sz-med"),"guest")
    await assert.rejects(submit(a,{op:"request",branch:"sz-med",id:"m1",quantity:1,revision:current(a).revision}),/denied/)
    await sign(b,"sz-med")
    const net=buyerRecords(current(a),"sz").client
    const med=buyerRecords(current(b),"sz-med").client
    assert.match(net.id,/^CN-SZ-NET-01-C/)
    assert.match(med.id,/^CN-SZ-MED-01-C/)
    assert.notEqual(net.id,med.id)
    assert.match(net.number,/^SEN-P-/)
    assert.notEqual(net.number,med.number)
    assert.equal(net.email,med.email)
    assert.throws(()=>buyerRecords(current(b),"sz"),/denied/)
    await sign(a,"sz")
    assert.deepEqual(buyerRecords(current(a),"sz").client,net)
    await submit(a,{op:"request",branch:"sz",id:"p0",quantity:2,revision:current(a).revision})
    assert.equal(buyerRecords(current(b),"sz-med").quotes.length,0)
    assert.equal(current(b).actor,mail)
    await sign(b,"sz","hq@example.test")
    assert.equal(current(b).branches.sz.quotes[0].buyer,net.id)
  }finally{close(a);close(b)}
})
test("even two websites sharing an office and business use independent clients, carts and prices",async()=>{
  const key=open()
  try{
    await sign(key,"sz")
    const first=current(key).branches.sz
    await submit(key,{op:"add",branch:"sz",revision:current(key).revision,id:"p0",quantity:1,unit:28000})
    await sign(key,"sz-trade")
    const trade=current(key).branches["sz-trade"]
    assert.equal(first.business,trade.business)
    assert.notEqual(first.code,trade.code)
    assert.notEqual(first.clients[mail].id,trade.clients[mail].id)
    assert.deepEqual(buyerRecords(current(key),trade.id).cart,{})
    assert.equal(trade.stock.p0.price,23500)
    assert.throws(()=>buyerRecords(current(key),"sz"))
    await sign(key,"sz")
    assert.equal(buyerRecords(current(key),"sz").cart.p0.quantity,1)
  }finally{close(key)}
})
test("every listing is scoped through lookup, stock, sale and price write",()=>{
  const w=hq()
  assert.deepEqual(offered(w.branches["sz-med"]).map(p=>p.id),["m1","m2"])
  assert.ok(offered(w.branches["gr-fabric"]).every(p=>p.sku.startsWith("TEX-")))
  assert.throws(()=>transact(w,{revision:0,op:"price",branch:"sz-med",id:"p0",amount:"10",currency:"CNY"}),/denied/)
  w.actor="medical@example.test"
  assert.throws(()=>transact(w,{revision:0,op:"receive",branch:"sz",id:"p0",quantity:"2",amount:"10",currency:"CNY",ref:"PO-1"}),/denied/)
})
function operation(w,kind,values={}){
  return {op:"link",kind,revision:w.revision,branch:"sz",reason:"Verified example",confirm:"yes",...values}
}
test("client links require authorized preview and confirmation, preserve both records and undo cleanly",()=>{
  const w=hq()
  const rows=directory(w,"client")
  const [left,right,third]=["sz","sz-med","dhaka"].map(k=>rows.find(r=>r.site===k).id)
  const snapshot=structuredClone(w.branches)
  assert.equal(overview(w,"client").groups.length,0)
  assert.equal(propose(w,"client",left,right).selected.length,2)
  const f=operation(w,"client",{left,right})
  assert.throws(()=>manageLinks(w,{...f,confirm:""}))
  assert.throws(()=>manageLinks(w,{...f,right:"not-a-member"}))
  manageLinks(w,f)
  const first=overview(w,"client").groups[0]
  assert.match(first.id,/^SEN-CUS-/)
  assert.throws(()=>manageLinks(w,f),/stale/)
  assert.throws(()=>manageLinks(w,{...f,revision:w.revision}),/duplicate/)
  manageLinks(w,operation(w,"client",{left,right:third}))
  const merged=overview(w,"client").groups[0]
  assert.equal(merged.members.length,3)
  manageLinks(w,operation(w,"client",{op:"unlink",group:merged.id}))
  assert.equal(overview(w,"client").groups[0].id,first.id)
  manageLinks(w,operation(w,"client",{op:"unlink",group:first.id}))
  assert.equal(overview(w,"client").groups.length,0)
  assert.deepEqual(w.branches,snapshot)
  assert.deepEqual(w.events.map(e=>e.op),["unlink","unlink","link","link"])
})
test("site and product grouping never links unrelated catalogue items or client identities",()=>{
  const w=hq()
  const items=directory(w,"product")
  const [left,right]=items.filter(r=>r.sku==="NET-001").map(r=>r.id)
  const wrong=items.find(r=>r.sku==="MED-001").id
  assert.throws(()=>propose(w,"product",left,wrong),/different/)
  manageLinks(w,operation(w,"product",{left,right}))
  manageLinks(w,operation(w,"site",{left:w.branches.sz.code,right:w.branches["sz-med"].code}))
  assert.equal(overview(w,"client").groups.length,0)
  assert.equal(w.branches.sz.stock.p0.price,28000)
  assert.equal(w.branches.dhaka.stock.p0.price,580000)
  assert.equal(overview(w,"product").groups.length,1)
  assert.equal(overview(w,"site").groups.length,1)
})
test("a salesperson, buyer, or web editor cannot read or forge central links",()=>{
  for(const actor of ["sales","web","buyer"]){
    const w=hq()
    const [left,right]=directory(w,"client").map(c=>c.id)
    w.actor=actor+"@example.test"
    assert.throws(()=>directory(w,"client"),/denied/)
    assert.throws(()=>manageLinks(w,operation(w,"client",{left,right})),/denied/)
    assert.equal(w.links.length,0)
  }
})
test("appearance-only publication and restore cannot affect other websites",async()=>{
  const w=hq(),g=w.branches["gr-fabric"]
  const old=structuredClone(g.site.design.published),other=structuredClone(w.branches.gr)
  const doc=g.site.published
  const edit=(op,extra={})=>editSite(w,{branch:g.id,revision:w.revision,locale:"en",op,
    news:doc.news[0].title.en,story:doc.news[0].body.en,about:doc.home.intro.en,
    headline:old.headline.en,layout:"split",motion:"zoom",color:"#123abc",...extra})
  await assert.rejects(edit("save",{color:"url(untrusted)"}))
  await edit("save")
  assert.deepEqual(g.site.design.published,old)
  await edit("publish")
  assert.equal(g.site.design.published.color,"#123abc")
  await edit("restore")
  await edit("publish")
  assert.deepEqual(g.site.design.published,old)
  assert.deepEqual(w.branches.gr,other)
})
test("central test database atomically rejects stale updates across sessions",()=>{
  const db=sandboxDatabase()
  const a={...db.read(),actor:"hq@example.test"},b={...db.read(),actor:"hq@example.test"}
  for(const [w,amount] of [[a,"25"],[b,"30"]])transact(w,{op:"price",branch:"sz",revision:0,currency:"CNY",id:"p0",amount})
  db.save(a,0)
  assert.throws(()=>db.save(b,0),/stale/)
  assert.equal(db.read().branches.sz.stock.p0.price,2500)
  assert.equal(db.read().events.length,1)
})
