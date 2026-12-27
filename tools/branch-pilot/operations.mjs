import { canTransitionQuotation, isQuotationSaleEligible } from "../../lib/quotations/workflow.ts"
import { makeSite } from "./sites.mjs"
import { markets, products, listing, makeStock, today } from "./catalog.mjs"

export const accounts = {
  "buyer@example.test":{role:"buyer", branches:markets.filter(m=>m.active).map(m=>m.id)},
  "demo@example.test":{role:"buyer",branches:["sz","sz-med","dhaka","gr-fabric"]},
  "medical@example.test":{role:"staff",branches:["sz-med"]},
  "second@example.test":{role:"buyer", branches:["sz"]},
  "sales@example.test":{role:"staff", branches:["sz"]},
  "hq@example.test":{role:"central", branches:markets.map(m=>m.id)},
  "web@example.test":{role:"editor", branches:["sz","gr","pt","gr-fabric"]}
}
export function check(ok,code="invalid") { if(!ok) throw new Error(code) }
export function createWorkspace(){
  const branches=Object.fromEntries(markets.map(m=>[m.id,{
    ...m,stock:makeStock(m),site:makeSite(m),carts:{},clients:{},quotes:[],orders:[],purchases:[]
  }]))
  const work={revision:0,actor:null,actorSite:null,events:[],links:[],branches}
  for(const id of accounts["demo@example.test"].branches)register(work,id,"demo@example.test")
  return work
}
export function register(work,id,email){
  const b=work.branches[id]
  check(b?.active&&accounts[email]?.role==="buyer"&&accounts[email].branches.includes(id),"denied")
  if(!b.clients[email]){
    const localId=b.code+"-C"+String(Object.keys(b.clients).length+1).padStart(4,"0")
    const sequence=1+Object.values(work.branches).reduce((n,site)=>n+Object.keys(site.clients).length,0)
    const number="SEN-P-"+String(sequence).padStart(6,"0")
    b.clients[email]={id:localId,number,email,site:id,country:b.country,business:b.business}
  }
  return b.clients[email]
}
export function membership(work,branchId) {
  const user=Object.hasOwn(accounts,work.actor)?accounts[work.actor]:null
  if(!user?.branches.includes(branchId))return "guest"
  if(user.role==="buyer" && (work.actorSite!==branchId||!work.branches[branchId].clients[work.actor]))return "guest"
  return user.role
}
export function permitted(role,section){
  return ({directory:["central"],buyer:["buyer"],ops:["staff","central"],prices:["central"],website:["central","editor"]})[section]?.includes(role)??false
}
export function buyerRecords(state,branchId){
  check(membership(state,branchId)==="buyer","denied")
  const branch=state.branches[branchId],client=branch.clients[state.actor],mine=r=>r.buyer===client.id
  return {client,cart:branch.carts[client.id]??{}, quotes:branch.quotes.filter(mine), orders:branch.orders.filter(mine)}
}
export function minor(str) {
  check(typeof str==="string" && /^(0|[1-9]\d{0,6})(\.\d{1,2})?$/.test(str),"amount")
  const [units,frac=""]=str.split(".")
  const value=Number(units)*100+Number(frac.padEnd(2,"0"))
  check(value>0,"amount")
  return value
}
function qty(s) { check(/^[1-9]\d{0,3}$/.test(String(s))); return Number(s) }
function date(s){
  check(/^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s)
  return s
}
function validProduct(branch,id){check(Object.hasOwn(branch.stock,id)&&products.some(p=>p.id===id),"denied")}
function reserve(branch,actor,lines,quote=null) {
  check(lines.length)
  let total=0
  for(const {id,quantity,unit} of lines) {
    validProduct(branch,id)
    check(unit>0,"price")
    check(quantity<=listing(branch,id).available,"stock")
    total+=unit*quantity
  }
  check(Number.isSafeInteger(total))
  for(const line of lines)branch.stock[line.id].held+=line.quantity
  const ref=branch.id.toUpperCase()+"-SO-"+(1001+branch.orders.length)
  branch.orders.unshift({ref,lines,buyer:actor,status:"reserved",currency:branch.currency,quote,total,day:today(branch)})
  return ref
}
// The adapter commits a copy only after every check succeeds. A stale form
// cannot repeat a receipt, convert a quote twice or overwrite a later edit.
export function transact(work,form) {
  check(Number(form.revision)===work.revision,"stale")
  const role=membership(work,form.branch)
  const op=form.op
  const scope=({price:"prices",offer:"ops",receive:"ops",dispatch:"ops",cancel:role==="buyer"?"buyer":"ops",
    add:"buyer",remove:"buyer",checkout:"buyer",request:"buyer",accept:"buyer"})[op]
  check(permitted(role,scope),"denied")
  const b=structuredClone(work.branches[form.branch])
  check(b.active||op==="price","denied")
  const actor=role==="buyer"?b.clients[work.actor].id:work.actor
  const id=form.id
  const cart=b.carts[actor]??{}
  const quote=b.quotes.find(q=>q.ref===form.ref)
  const order=b.orders.find(o=>o.ref===form.ref)
  if(["price","add","remove","request","receive"].includes(op)) validProduct(b,id)
  switch(op){
    case "price": {
      check(form.currency===b.currency,"amount")
      b.stock[id].price=form.amount===""?null:minor(form.amount)
      b.stock[id].expiry=form.expiry?date(form.expiry):null
      break
    }
    case "add": {
      const quantity=qty(form.quantity)+(cart[id]?.quantity??0)
      const {available,price}=listing(b,id)
      check(price && price===Number(form.unit),"price")
      check(quantity<=available && quantity<=9999,"stock")
      cart[id]={id,quantity,unit:price}
      b.carts[actor]=cart
      break
    }
    case "remove": delete cart[id]; break
    case "checkout": {
      const lines=Object.values(cart)
      for(const line of lines)check(line.unit===listing(b,line.id).price,"price")
      reserve(b,actor,lines)
      b.carts[actor]={}
      break
    }
    case "request": {
      const quantity=qty(form.quantity)
      b.quotes.unshift({id,quantity,ref:b.id.toUpperCase()+"-Q-"+(1001+b.quotes.length),
        status:"reviewing",buyer:actor,currency:b.currency,day:today(b),convertedOrderId:null})
      break
    }
    case "offer": {
      check(quote&&canTransitionQuotation(quote.status,"approve"),"denied")
      check(quote.status==="reviewing"&&form.currency===b.currency)
      quote.status="approved"
      check(canTransitionQuotation(quote.status,"issue"))
      quote.unit=minor(form.amount)
      quote.status="quoted"
      quote.expiry=date(form.expiry)
      check(quote.expiry>=today(b),"expired")
      break
    }
    case "accept":{
      check(quote?.buyer===actor,"denied")
      check(canTransitionQuotation(quote.status,"accept",quote.expiry,today(b)),"expired")
      quote.status="accepted"
      check(isQuotationSaleEligible(quote))
      const {quantity,unit}=quote
      quote.convertedOrderId=reserve(b,actor,[{id:quote.id,quantity,unit}],quote.ref)
      quote.status="converted_to_sale"
      break
    }
    case "dispatch":
    case "cancel":{
      check(order && order.status==="reserved" && (role!=="buyer" || order.buyer===actor),"denied")
      for(const line of order.lines){
        b.stock[line.id].held-=line.quantity
        if(op==="dispatch")b.stock[line.id].physical-=line.quantity
      }
      order.status=op==="cancel"?"cancelled":"dispatched"
      break
    }
    case "receive":{
      const quantity=qty(form.quantity), unit=minor(form.amount)
      check(form.currency===b.currency && /^[\w.-]{2,36}$/.test(form.ref))
      check(!b.purchases.some(p=>p.ref===form.ref),"duplicate")
      b.stock[id].physical+=quantity
      b.purchases.unshift({id,quantity,unit,ref:form.ref,day:today(b),currency:b.currency})
      break
    }
    default: check(false,"denied")
  }
  work.branches[b.id]=b
  record(work,b.id,op,form.ref||id||"")
}
export function record(work,branch,op,ref) {
  work.events.unshift({branch,actor:work.actor,op,ref,time:new Date().toISOString(),revision:++work.revision})
}
