// Local integration check. Never accept a remote URL, a real mailbox or a user-supplied product.
import {randomUUID} from "node:crypto"
import assert from 'node:assert/strict'
const admin='sen.localhost:46320', shop='127.0.0.1:46322', inbox='127.0.0.1:46324'
const url=(host,path)=>'http://127.0.0.1:'+host.split(':')[1]+path
import http from "node:http"
function client(){
 const jar=new Map()
 return async function req(host,path,data,origin="http://"+host){
 const encoded=data instanceof FormData?new Response(data):null
 let body=encoded?Buffer.from(await encoded.arrayBuffer()):data?new URLSearchParams(data).toString():null

 return new Promise((resolve,reject)=>{
 const request=http.request(url(host,path),{method:data?'POST':'GET',headers:{Host:host,Cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),...(body?{Origin:origin,'Content-Type':encoded?encoded.headers.get('content-type'):'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)}:{})}},res=>{
 let txt=''
 res.setEncoding("utf8")
 res.on('data',ch=>txt+=ch)
 res.on('end',()=>{
 for(const c of (res.headers['set-cookie']||[])){
 const part=c.split(';')[0],i=part.indexOf('='),k=part.slice(0,i),v=part.slice(i+1)
 if(v)jar.set(k,v);else jar.delete(k)
 }
 const to=res.headers.location
 resolve({status:res.statusCode,txt,to})
 })
 });request.on('error',reject);request.end(body)
 })
 }
}
async function office(who='0'){
 const h=client();assert.equal((await h('sen.localhost:46321','/demo',{who})).status,303);return h
}

if(process.argv[2]!=="--local") throw Error("Start a disposable preview and run with --local")
assert((await client()('sen.localhost:46321','/')).txt.includes('SEN · LOCAL PREVIEW'))

const staff=await office(), visitor=client()
const path="/admin/branch-customers"
const list=await staff(admin,path+"/prices")
assert.equal(list.status,200)
assert(list.txt.includes("Chinese product details")&&list.txt.includes("AOC-24B2"))
const filtered=await staff(admin,path+"/prices?q=aoc")
assert(filtered.txt.includes("AOC-24B2")&&!filtered.txt.includes("NET-001"))
const visible=r=>r.txt.replace(/<script[^]*?<\/script>/g,"").replace(/<[^>]*>/g," ").replace(/\s+/g," ")
const results=async(q='aoc')=>visitor(shop,'/products?q='+encodeURIComponent(q))
const show=async q=>visible(await results(q))
const page=await results()
assert(!/BDT|৳|PRIVATE_FIXTURE|PRIVATE-FIXTURE|INACTIVE-FIXTURE|18500|18,500/.test(page.txt))
const articles=page.txt.match(/<article\b[^]*?<\/article>/g)||[]
assert.equal(articles.length,3)
const [a,b,c]=articles
assert(a.includes("AOC-24B2")&&!/立即订购|CNY|¥|询价/.test(a))
assert(b.includes("AOC-Q27G")&&b.includes("CNY 1,280.00")&&b.includes("立即订购"))
assert(c.includes("AOC-U32V")&&c.includes("CNY 1,799.00")&&c.includes("暂时缺货")&&!c.includes("立即订购"))
for(const term of ["AOC","ＡｏＣ","显示器","AOC24B2","dsp-q27g"])assert((await show(term)).includes("AOC-"))
const detail=async id=>visitor(shop,"/products/"+id+"?lang=zh")
const ids=articles.map(html=>html.match(/href="\/products\/([a-f0-9-]{36})/)[1])
const product=ids[0],noPrice=await detail(product)
assert(!/BDT|৳|PRIVATE_FIXTURE|18500|18,500|CNY|立即订购/.test(noPrice.txt))
assert(visible(noPrice).includes("技术规格")&&visible(noPrice).includes("低蓝光")&&visible(noPrice).includes("1920 × 1080"))
console.log("PASS public catalogue, case, Chinese, SKU, model, full details, alphabetical order and price silence")
const rev=list.txt.split('name="product" value="'+product+'"')[1].match(/name="revision" value="(\d+)"/)[1]
const update=(unit,revision,published="1",extra={})=>staff(admin,path+"/prices/update",{product,variant:"",unit,revision:String(Number(rev)+revision),published,available:"5",expires:"",return:"list",...extra})
assert((await update("280.50",0,"1",{zhName:"AOC 24 英寸全高清显示器",zhDescription:"本地显示测试",zhFeatures:"低蓝光模式",zhSpecs:"刷新率：75 Hz"})).to?.includes("result=saved"))
try {
  assert((await show("24B2")).includes("CNY 280.50"))
  const view=visible(await detail(product))
  assert(view.includes("本地显示测试")&&view.includes("立即订购")&&view.includes("CNY 280.50"))
  assert((await update("399",1,"0")).to?.includes("result=saved"))
  assert(!visible(await detail(product)).includes("CNY")&&visible(await detail(product)).includes("本地显示测试"))
} finally {
  assert((await update("",2,"1",{zhName:"",zhDescription:"",zhFeatures:"",zhSpecs:"",available:"0"})).to?.includes("result=saved"))
}
console.log("PASS admin pricing and Chinese edits immediately visible, hidden price removed, test state reset")
const order=ids[1]
const next=await visitor(shop,"/quote?order="+order+"&lang=en")
assert(next.to?.includes("order="+order))
const email="order"+randomUUID().slice(0,10)+"@example.test"
const auth=data=>visitor(shop,"/auth?lang=en",{next:"/quote",order,...data})
assert((await auth({op:"start",email})).to?.includes("order="+order))
const mail=await client()(inbox,"/")
const pin=mail.txt.match(new RegExp(email.replaceAll(".","\\.")+"<strong>([0-9]{4})"))?.[1]
assert(pin)
const signed=await auth({op:"verify",pin})
assert(signed.to?.includes("/quote?")&&signed.to.includes("order="+order))
const review=await visitor(shop,"/quote?order="+order+"&lang=en")
assert(visible(review).includes("Review order request")&&!review.txt.includes("payment-gateway"))
const req=review.txt.match(/name="request" value="([a-f0-9-]{36})"/)[1]
const send=(id,qty,ver,request=randomUUID())=>visitor(shop,"/submit?lang=en",{intent:"order",item:id+":"+ver,quantity:String(qty),request})
for(const [id,q,v] of [[order,8,1],[order,1,0],[ids[0],1,0],[ids[2],1,1]])assert((await send(id,q,v)).to?.includes("changed=1"))
for(let i=0;i<2;i++)assert((await send(order,2,1,req)).to?.includes("ordered=1"))
const acct=visible(await visitor(shop,"/account?lang=en"))
const id=acct.match(/Shenzhen customer ID · ([\w-]{36})/)?.[1]
assert(id&&acct.includes("CNY 2,560.00")&&acct.match(/SZ-OR-/g)?.length===1)
const hq=visible(await staff(admin,path+"?id="+id))
assert(hq.includes("Order request")&&hq.includes("SZ-OR-")&&hq.includes("2,560.00"))
console.log("PASS customer login and order intent, price and stock rechecks, duplicate protection, manual HQ review without payment")
