import test from "node:test"
import assert from "node:assert/strict"
import { buyerRecords, createWorkspace, minor, transact, register, accounts } from "./operations.mjs"
import { listing, today, categories } from "./catalog.mjs"
import { editSite } from "./website.mjs"
import { apply, current, open, close, local } from "./session.mjs"
import { loopback } from "./loopback.mjs"

test("desktop and default previews keep separate loopback origins and cookies",()=>{
  const standard=loopback(false), desktop=loopback(true)
  assert.equal(standard.origin,"http://127.0.0.1:46180")
  assert.equal(desktop.origin,"http://127.0.0.1:46181")
  assert.notEqual(standard.cookie,desktop.cookie)
  for(const endpoint of [standard,desktop]){
    assert.equal(new URL(endpoint.origin).host,endpoint.host)
    assert.equal(new URL(endpoint.origin).port,endpoint.port)
  }
})

function fixture(){
  const w=createWorkspace()
  function run(actor,op,values={}){
    w.actor=actor+"@example.test"
    if(accounts[w.actor]?.role==="buyer"&&accounts[w.actor].branches.includes(values.branch??"sz")){
      w.actorSite=values.branch??"sz"
      register(w,w.actorSite,w.actor)
    }
    transact(w,{op,branch:"sz",revision:w.revision,id:"p0",quantity:"2",currency:"CNY",...values})
  }
  return {w,run}
}
test("base price and money arithmetic do not use exchange rates",()=>{
  const {w,run}=fixture()
  assert.equal(new Set(Object.values(w.branches).map(m=>m.country)).size,10)
  assert.equal(Object.keys(w.branches).length,15)
  assert.equal(categories.length,9)
  assert.equal(w.branches.dhaka.stock.p0.price,580000)
  assert.equal(w.branches.sz.stock.p0.price,28000)
  assert.equal(minor("1.01"),101)
  for(const n of ["-1","1e2","1.001","0.00","10,00","Infinity"])assert.throws(()=>minor(n))
  run("hq","price",{branch:"gr",amount:"99.99",currency:"EUR"})
  assert.equal(w.branches.gr.stock.p0.price,9999)
  assert.equal(w.branches.pt.stock.p0.price,4200)
  assert.throws(()=>run("hq","price",{amount:"150",currency:"BDT"}))
  assert.equal(w.branches.sz.stock.p0.price,28000)
})
test("only valid branch pricing can enter or check out of a cart",()=>{
  const {w,run}=fixture()
  run("buyer","add",{unit:28000})
  run("hq","price",{amount:"299"})
  assert.throws(()=>run("buyer","checkout"),/price/)
  run("hq","price",{amount:"280",expiry:"2025-01-01"})
  assert.equal(listing(w.branches.sz,"p0").price,null)
  assert.throws(()=>run("buyer","add",{unit:28000}),/price/)
  run("hq","price",{amount:""})
  assert.equal(listing(w.branches.sz,"p0").price,null)
  assert.throws(()=>run("buyer","checkout"),/price/)
  run("buyer","request")
  assert.equal(w.branches.sz.orders.length,0)
})
test("two unit quotation preserves the agreed price, reserves once and releases once",()=>{
  const {w,run}=fixture()
  run("buyer","add",{branch:"dhaka",unit:580000})
  const bd=structuredClone(w.branches.dhaka)
  run("buyer","request")
  const ref="SZ-Q-1001"
  run("sales","offer",{ref,amount:"280",expiry:"2099-01-01"})
  run("hq","price",{amount:"340"})
  assert.throws(()=>run("second","accept",{ref}),/denied/)
  assert.deepEqual(buyerRecords(w,"sz").quotes,[])
  run("buyer","accept",{ref})
  assert.throws(()=>run("buyer","accept",{ref}))
  const order=w.branches.sz.orders[0]
  assert.equal(order.total,56000)
  assert.equal(order.currency,"CNY")
  assert.equal(listing(w.branches.sz,"p0").available,10)
  assert.throws(()=>run("second","cancel",{ref:order.ref}))
  run("hq","cancel",{ref:order.ref})
  assert.throws(()=>run("hq","cancel",{ref:order.ref}))
  assert.equal(listing(w.branches.sz,"p0").available,12)
  assert.deepEqual(w.branches.dhaka,bd)
})
test("stale submit and overselling cannot partially commit multiple lines",()=>{
  const {w,run}=fixture()
  run("buyer","add",{unit:28000})
  run("buyer","add",{id:"p1",unit:13400,quantity:"13"})
  run("second","add",{id:"p1",unit:13400})
  run("second","checkout")
  assert.throws(()=>run("buyer","checkout",{revision:0}),/stale/)
  assert.throws(()=>run("buyer","checkout"),/stock/)
  assert.equal(w.branches.sz.stock.p0.held,0)
  assert.equal(w.branches.sz.orders.length,1)
  assert.equal(Object.keys(buyerRecords(w,"sz").cart).length,2)
})
test("server rejects forged branch, role, customer, product and duplicate receipt",()=>{
  const {w,run}=fixture()
  for(const who of ["buyer","sales","web","unknown"])assert.throws(()=>run(who,"price",{amount:"12",role:"central"}),/denied/)
  assert.throws(()=>run("sales","receive",{branch:"dhaka",currency:"BDT",ref:"GR-01",amount:"1"}),/denied/)
  assert.throws(()=>run("buyer","add",{id:"constructor",unit:1}))
  assert.throws(()=>run("buyer","add",{branch:"__proto__"}))
  assert.throws(()=>run("buyer","add",{unit:1}))
  assert.throws(()=>run("buyer","add",{unit:28000,quantity:"-3"}))
  run("sales","receive",{ref:"IN-1",amount:"120"})
  assert.throws(()=>run("sales","receive",{ref:"IN-1",amount:"120"}),/duplicate/)
  assert.equal(w.branches.sz.stock.p0.physical,14)
  run("buyer","add",{unit:28000})
  run("buyer","checkout")
  run("sales","dispatch",{ref:"SZ-SO-1001"})
  assert.equal(w.branches.sz.stock.p0.physical,12)
  assert.equal(w.branches.sz.stock.p0.held,0)
  assert.throws(()=>run("sales","cancel",{ref:"SZ-SO-1001"}))
})
test("local midnight is branch-specific",()=>{
  const {branches}=createWorkspace(),at=new Date("2026-02-28T16:01:00Z")
  assert.equal(today(branches.sz,at),"2026-03-01")
  assert.equal(today(branches.dhaka,at),"2026-02-28")
})
test("site draft, publication, rollback, access and stale revision",async()=>{
  const {w}=fixture()
  const pt=structuredClone(w.branches.pt)
  const gr=w.branches.gr
  const edit=(op,args={})=>editSite(w,{op,branch:"gr",revision:w.revision,locale:"en",
    about:"New about",news:"New item",story:"Body",...args})
  w.actor="sales@example.test"
  await assert.rejects(edit("save"),/denied/)
  w.actor="web@example.test"
  await assert.rejects(edit("save",{branch:"us"}),/denied/)
  await assert.rejects(edit("save",{header:{size:1}}),/denied/)
  await edit("save")
  assert.notEqual(gr.site.published.home.intro.en,"New about")
  await assert.rejects(edit("publish",{revision:0}),/stale/)
  await edit("publish")
  assert.equal(gr.site.published.home.intro.en,"New about")
  await edit("restore")
  assert.equal(gr.site.published.home.intro.en,"New about")
  await edit("publish")
  assert.notEqual(gr.site.published.home.intro.en,"New about")
  assert.deepEqual(w.branches.pt,pt)
})
test("local inbox only, code single use and workspace isolation",async()=>{
  const a=open(),b=open()
  const w=current(a)
  assert.equal(local(new Headers({host:"shenzhenwaqia.sen.com.bd"})),false)
  await assert.rejects(apply(w,{op:"mail",email:"external@unknown.test",revision:0}),/denied/)
  await apply(w,{op:"mail",email:"sales@example.test",revision:0})
  const code=w.mail.code
  await assert.rejects(apply(w,{op:"verify",code:"000000",revision:1}),/code/)
  await apply(w,{op:"verify",code,revision:1})
  await assert.rejects(apply(w,{op:"verify",code,revision:2}),/code/)
  assert.equal(w.actor,"sales@example.test")
  assert.equal(current(b).actor,null)
  close(a);close(b)
  assert.equal(current(a),undefined)
})
