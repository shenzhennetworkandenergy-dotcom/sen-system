// Local integration check. Never accept a remote URL, a real mailbox or a user-supplied product.
import {randomUUID} from "node:crypto"
import assert from 'node:assert/strict'
const admin='sen.localhost:46300', shop='127.0.0.1:46302', inbox='127.0.0.1:46304'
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
 const h=client();assert.equal((await h('sen.localhost:46301','/demo',{who})).status,303);return h
}

if(process.argv[2]!=="--local") throw Error("Start a disposable preview and run with --local")
assert((await client()('sen.localhost:46301','/')).txt.includes('SEN · LOCAL PREVIEW'))
const run=randomUUID().slice(0,8)
const model="SZ-CHECK-"+run.toUpperCase()
const sku="SEN-WAQIA-"+model
const f=await office(), h=await f(admin,'/admin/products/new')
const action=h.txt.match(/<form class="space-y-6".*?name="(\$ACTION_ID_\w+)"/)?.[1]
assert(action)
const form=new FormData()
form.set(action,'')
for(const [k,v] of Object.entries({name:"Local integration check",sku,brand_id:"00000002-aaaa-4abc-9abc-000000000001",model_number:model,business_category_id:"50bb9664-11e2-4760-bc3a-0b0579ab5b1a",status:"active",product_type:"simple",currency:"BDT",regular_price:"5800",stock_status:"in_stock",waqia_price:"275.50",waqia_quantity:"8",waqia_publish:"on",submit_intent:"save"}))form.set(k,v)
const r=await f(admin,'/admin/products/new',form)

const product=r.to?.match(/products\/([a-f0-9-]{36})\?success=/)?.[1]
assert(product,"New central product did not save")
const results=await client()(shop,'/products?lang=en&q='+sku)
assert(results.txt.includes("CNY 275.50") && !results.txt.includes('BDT') && results.txt.includes(sku))
const customer=client(), staff=await office()
const email='check'+run+'@example.test'
const auth=body=>customer(shop,'/auth?lang=en',body)
const first=await auth({op:"start",email})
assert.equal(first.status,303)
const mail=await client()(inbox,'/')
const pin=mail.txt.match(new RegExp(email.replaceAll(".","\\.")+"<strong>([0-9]{4})"))?.[1]
assert(pin,"No delivery")
const invalid=await auth({op:"verify",pin:pin==='1111'?'2222':'1111'})
assert(invalid.to?.includes('error=pin'))
assert.equal((await customer(shop,'/account?lang=en')).status,307)
const correct=await auth({op:"verify",pin})
assert(correct.to?.includes('/account?'))
const visible=r=>r.txt.replace(/<script[^]*?<\/script>/g,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
const details=async()=>visible(await customer(shop,'/account?lang=en'))
const account=await details()
assert(account.includes(email))
const id=account.match(/Shenzhen customer ID · ([\w-]{36})/)?.[1]
assert(id,account.slice(-530))

const list='/admin/branch-customers'
const panel=async()=>visible(await staff(admin,list+'?id='+id))
assert((await panel()).includes(email))
const p=await customer(shop,'/quote?lang=en&item='+sku)
const requested=p.txt.match(/name="request" value="([\w-]+)"/)?.[1]
const line=p.txt.match(new RegExp('value="('+product+':\\d+)"'))?.[1]
assert(requested && line,visible(p).slice(-350))
const rev=Number(line.split(':')[1])
const update=(unit,revision,published="1")=>staff(admin,list+'/prices/update',{product,variant:'',unit,revision:String(revision),published,available:'8',expires:'',return:'product'})
assert((await update('282.50',rev)).to.includes('waqia=saved'))
assert((await update('100.00',rev)).to.includes('waqia=stale'))
const show=async()=>visible(await customer(shop,"/products?lang=en&q="+sku))
assert((await show()).includes("282.50")&&!(await show()).includes("BDT"))
const post=(item)=>customer(shop,"/submit?lang=en",{item,quantity:'2',request:requested})
assert((await post(line)).to.includes("changed"))
assert((await post(product+':'+(rev+1))).to.includes("submitted"))
assert((await post(product+':'+(rev+1))).to.includes("submitted"))
assert((await update("275.50",rev+1,"0")).to.includes('waqia=saved'))
assert(!(await show()).includes("CNY 275.50"))
const saved=await details()
assert.equal(saved.match(/SZ-Q-/g)?.length,1)
assert(saved.includes("565.00"))
const ref=saved.match(/SZ-Q-[A-Z0-9]+/)[0]
const seen=await panel()
assert(seen.includes(ref)&&seen.includes('565.00'))
const act=(op,revision,params={})=>staff(admin,list+"/update",{op,revision:String(revision),id,...params})
assert((await act("approve",2,{ref})).to.includes("saved=approve"))
assert((await details()).includes('Approved'))
assert((await act('issue',3,{ref})).to.includes("saved=issue"))
assert((await details()).includes('Issued'))
assert((await auth({op:'logout'})).status===303)
assert.equal((await customer(shop,'/account?lang=en')).status,307)
await auth({op:"start",email})
assert((await auth({op:"verify",pin})).to.includes("/account"))
assert((await details()).includes(ref))
assert((await act("archive",4)).to.includes("saved=archive"))
assert.equal((await customer(shop,'/account?lang=en')).status,307)
assert((await act("restore",5)).to.includes("saved=restore"))
assert.equal((await customer(shop,'/account?lang=en')).status,307)
const anon=await client()(admin,list+'/prices');assert(!anon.txt.includes('NET-001')&&(anon.status===307||anon.txt.includes('NEXT_REDIRECT;replace;/login')))
assert.equal((await client()(shop,'/submit',{item:line},'http://example.test')).status,403)
console.log('PASS register, prices, stale request, snapshot, approval and issue, PIN return, archive revocation and access')
