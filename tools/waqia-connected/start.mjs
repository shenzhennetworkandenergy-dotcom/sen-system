import {migrateCommerce} from "../../scripts/migrate-shenzhen-commerce.mjs"
import {migrateUsdOffice} from "../../scripts/migrate-waqia-usd-office.mjs"
import {examples} from "./catalogue-fixtures.mjs"
// The HQ account and product master are disposable. Customer login and quotes use the actual branch store.
import { cpSync } from "node:fs"
import { newWorkspace } from "./provision.mjs"
import { mailbox } from "./mailbox.mjs"
import { categories, products, markets, makeStock } from "../branch-pilot/catalog.mjs"
import { setPrice, setProductUsd } from "../../lib/waqia/connected.mjs"
// Disposable local services for exercising the real SEN dashboard without live credentials.
import {createServer} from "node:http"
import {createHmac,randomBytes,randomUUID} from "node:crypto"
import {spawn} from "node:child_process"
import {existsSync,readFileSync} from "node:fs"
import {previewStore} from "../waqia-usd/preview-store.mjs"
import {fileURLToPath} from "node:url"
import {createRequire} from "node:module"


if(process.argv[2]!=="--local")throw Error("Run with --local in the isolated worktree.")
const base=fileURLToPath(new URL("../../",import.meta.url)).replaceAll("\\","/");
const {createServerClient}=createRequire(base+"package.json")("@supabase/ssr")
for(const dir of [base,base+"tools/waqia-connected/"])for(const name of [".env",".env.local",".env.development",".env.development.local"]){
  if(existsSync(dir+name))throw Error("Use a worktree without environment files.")
}
const commerce=process.argv[3]==="--commerce" || process.argv[3]==="--usd-office"
const enabled=process.argv[3]!=="--off"
const usdOffice=process.argv[3]==="--usd-office"
const catalogue=process.argv[3]==="--catalogue" || usdOffice
const usdPreview=catalogue && !usdOffice && process.argv.includes("--usd")
const sample="00000001-aaaa-4abc-9abc-000000000166"
const photo=base+"tools/waqia-usd/local-data/photos/195.jpg"
const mockPort=usdOffice?46331:catalogue?46321:enabled?46301:46311, appPort=usdOffice?46330:catalogue?46320:enabled?46300:46310
const host=usdOffice?"usd.localhost":enabled?"sen.localhost":"sen-sz-off.localhost"
const mock="http://127.0.0.1:"+mockPort, start="http://"+host+":"+mockPort, admin="http://"+host+":"+appPort
const secret=()=>randomBytes(32).toString("hex")
const localKey=secret(), appKey=secret(), signing=secret()
const users=["Central Admin","Second Admin","Employee","Han Wei 韩伟","Archived Admin","Inactive Admin"].map((full_name,i)=>({
  id:randomUUID(),email:"local"+i+"@example.test",full_name,
  role:i===2?"employee":i===3?"customer":"admin",status:i===5?"suspended":"active",
  archived_at:i===4?new Date().toISOString():null,avatar_path:null,avatar_emoji:"S",avatar_kind:"emoji",
}))
Object.assign(users[3],{phone:"+86 138 0000 0003",email:"han.wei@example.test",company_name:"Futian Link · Demo",country_code:"CN"})
if(usdOffice){
  users[2].full_name="Alex Morgan (Sample)"
  users.push({...users[2],id:randomUUID(),full_name:"Second Manager (Sample)",email:"other@example.test"})
}
const officePhotos=new Map([[sample,"195.jpg"],["00000001-aaaa-4abc-9abc-000000000167","2402.webp"]])
const sessions=new Map()
const encode=o=>Buffer.from(JSON.stringify(o)).toString("base64url")
function localSession(person){
  const now=Math.floor(Date.now()/1000)
  const user={id:person.id,email:person.email,role:"authenticated",aud:"authenticated",user_metadata:{},app_metadata:{}}
  const payload=encode({alg:"HS256",typ:"JWT"})+"."+encode({sub:user.id,aud:user.aud,role:user.role,iat:now,exp:now+21600,session_id:randomUUID(),iss:mock+"/auth/v1"})
  const token=payload+"."+createHmac("sha256",signing).update(payload).digest("base64url")
  sessions.set(token,{person,user,until:now+21600})
  return {access_token:token,refresh_token:secret(),user,expires_in:21600,token_type:"bearer"}
}

async function serve(req,res){
  res.setHeader("Cache-Control","private, no-store")
  const end=(status=403)=>res.writeHead(status).end()
  const json=(value,status=200)=>res.writeHead(status,{"content-type":"application/json"}).end(JSON.stringify(value))
  const url=new URL(req.url,mock)
  if(req.headers.host===new URL(start).host){
    if(req.method==="GET" && url.pathname==="/"){
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","X-Frame-Options":"DENY"})
      return res.end(`<!doctype html><html lang="en"><title>SEN · Local preview</title><style>body{font:16px system-ui;margin:12vh auto;padding:24px;max-width:510px;color:#153250}button{display:block;background:#0759c8;color:white;font:inherit;font-weight:600;border:0;border-radius:9px;padding:12px 24px;margin:12px 0;cursor:pointer}p{line-height:1.6}a{color:#0759c8}</style><main><strong>SEN · LOCAL PREVIEW</strong><h1>Admin dashboard</h1><p>Use a sample account. This preview runs on your computer with temporary customer records.</p><form method="post" action="/demo"><button name="who" value="0">Open SEN Admin</button><button name="who" value="1">Open as a second admin</button></form></main></html>`)
    }
    if(req.method!=="POST"||url.pathname!=="/demo"||req.headers.origin!==start||!(Number(req.headers["content-length"])<=128))return end()
    let body=""
    for await(const chunk of req) body+=chunk
    const which=new URLSearchParams(body).get("who")
    if(!which || !/^[0-5]$/.test(which))return end()
    const person=users[Number(which)]
    const client=createServerClient(mock,appKey,{cookieOptions:{path:"/",httpOnly:true,sameSite:"lax",secure:false},cookies:{
      getAll:()=>[],setAll:values=>res.setHeader("Set-Cookie",values.map(c=>c.name+"="+encodeURIComponent(c.value)+"; Path=/; HttpOnly; SameSite=Lax"))
    }})
    const {error}=await client.auth.signInWithPassword({email:person.email,password:localKey})
    if(error)return end(503)
    return res.writeHead(303,{location:admin+(usdOffice?"/admin/waqia-usd/customers":usdPreview?"/admin/products/"+sample:enabled?"/admin/branch-customers":"/admin")}).end()
  }
  if(req.headers.host!==new URL(mock).host || req.headers.origin || req.headers.apikey!==appKey)return end()
  const token=(req.headers.authorization??"").replace(/^Bearer /,"")
  const session=sessions.get(token)
  const person=session?.until>Date.now()/1000?session.person:null
  if(url.pathname==="/auth/v1/token" && req.method==="POST"){
    let body=""
    for await(const chunk of req)body+=chunk
    const credentials=JSON.parse(body)
    const who=users.find(u=>u.email===credentials.email)
    if(!who||credentials.password!==localKey)return end()
    return json(localSession(who))
  }
  if(url.pathname==="/auth/v1/user"&&req.method==="GET")return person?json(session.user):end(401)
  if(url.pathname==="/auth/v1/logout"&&req.method==="POST"){sessions.delete(token);return end(204)}
  if(usdOffice && req.method==="GET")for(const [id,file] of officePhotos){
    const path=base+"tools/waqia-usd/local-data/photos/"+file
    if(url.pathname==="/storage/v1/object/product-media/"+id+"/"+file && existsSync(path))
      return res.writeHead(200,{"Content-Type":file.endsWith(".jpg")?"image/jpeg":"image/webp"}).end(readFileSync(path))
  }
  if(usdPreview && req.method==="GET" && url.pathname==="/storage/v1/object/product-media/"+sample+"/195.jpg" && existsSync(photo))
    return res.writeHead(200,{"Content-Type":"image/jpeg"}).end(readFileSync(photo))
  if(!url.pathname.startsWith("/rest/v1/"))return end()
  if(url.pathname==="/rest/v1/rpc/current_sen_portal_role")return json(person?.role??null)
  if(url.pathname==="/rest/v1/rpc/admin_unviewed_work_counts")return json({orders:0,support:0,quotations:0,purchasing:0})
  if(url.pathname==="/rest/v1/rpc/admin_monthly_work_counts")return json({attendance:0,payroll:0,"warehouse-expenses":0,"donation-expenses":0})
  if(url.pathname==="/rest/v1/rpc/can_edit_waqia_website")return json(person?.role==="admin")
  // Only the isolated in-memory catalogue accepts product entry. No external connection.
  if(enabled && url.pathname==="/rest/v1/rpc/admin_save_product" && req.method==="POST"){
    let raw=""
    for await(const chunk of req)raw+=chunk
    const {actor_profile_id,requested_product_id,requested_product:p}=JSON.parse(raw)
    const actor=users.find(x=>x.id===actor_profile_id)
    if(actor?.role!=="admin"||actor.archived_at||actor.status!=="active"||p.currency!=="BDT")return end()
    const id=requested_product_id||randomUUID()
    const existing=masters.find(row=>row.id===id)
    if(requested_product_id&&!existing)return end()
    if(masters.some(row=>row.id!==id && row.sku===p.sku))return end(409)
    if(existing)Object.assign(existing,p)
    else masters.push({...p,id,created_at:new Date().toISOString()})
    return json(id)
  }
  if(!["GET","HEAD"].includes(req.method)){console.error("Blocked central write",url.pathname);return end()}
  let rows=[]
  if(usdPreview && url.pathname==="/rest/v1/product_categories")
    rows=[{id:"00000003-aaaa-4abc-9abc-000000000001",name:"Network adapters",parent_id:null,business_category_id:categories[0].id,is_active:true}]
  if(usdOffice && url.pathname==="/rest/v1/product_media" && url.searchParams.get("select")?.includes("storage_path")){
    const id=url.searchParams.get("product_id")?.slice(3)
    if(officePhotos.has(id)) rows=[{storage_path:id+"/"+officePhotos.get(id),variation_id:null}]
  }
  if(usdPreview && url.pathname==="/rest/v1/product_media" && url.searchParams.get("product_id")==="eq."+sample &&
      url.searchParams.get("select")==="storage_path" && existsSync(photo)) rows=[{storage_path:sample+"/195.jpg"}]
  if(commerce && url.pathname==="/rest/v1/quotation_requests" && url.searchParams.get("id")==="eq."+demoQuote.id)
    rows=[demoQuote]
  if(commerce && url.pathname==="/rest/v1/quotation_request_items" && url.searchParams.get("quotation_id")==="eq."+demoQuote.id)
    rows=demoQuote.quotation_request_items
  if(url.pathname==="/rest/v1/brands")rows=catalogue?[brand,{id:displays[0].brand_id,name:"AOC",is_active:true}]:[brand]
  if(url.pathname==="/rest/v1/business_categories")rows=categories.map((c,i)=>({...c,is_active:true,archived_at:null,sort_order:i,theme_color:"#0751ac"}))
  if(url.pathname==="/rest/v1/products"){
    rows=masters
    const model=url.searchParams.get("normalized_model_number")
    if(model?.startsWith("eq."))rows=rows.filter(p=>p.model_number===model.slice(3))
    const id=url.searchParams.get("id")
    if(id?.startsWith("eq."))rows=rows.filter(p=>p.id===id.slice(3))
    const select=url.searchParams.get("select")
    if((usdPreview||usdOffice) && select?.includes("category:business_categories!")){
      const slug=url.searchParams.get("slug")
      rows=rows.filter(p=>p.status==="active"&&p.public_catalogue_visible&&(!slug||(slug.startsWith("gt.")?p.slug>slug.slice(3):slug==="eq."+p.slug)))
        .map(p=>({...p,archived_at:null,brands:{name:p.id===sample?"Intel":brand.name},
          category:{...categories.find(c=>c.id===p.business_category_id),is_active:true,archived_at:null}}))
        .sort((a,b)=>a.slug.localeCompare(b.slug))
    }else if(select && select!=="*") rows=rows.map(row=>Object.fromEntries(select.split(",").map(k=>[k,row[k]])))
  }
  if(url.pathname==="/rest/v1/product_variations"){
    const id=url.searchParams.get("product_id")
    if(!id?.startsWith("eq.") || id==="eq."+variants[0].product_id) rows=variants
  }
  if(url.pathname==="/rest/v1/profiles"){
    rows=person?[person]:users.filter(u=>!u.archived_at)
    for(const field of ["id","role","status"]){
      const value=url.searchParams.get(field)
      if(value?.startsWith("eq."))rows=rows.filter(u=>u[field]===value.slice(3))
      if(value?.startsWith("in.("))rows=rows.filter(u=>value.slice(4,-1).split(",").includes(u[field]))
    }
  }
  for(const field of ["id","status","is_active","brand_id"]){
    const filter=url.searchParams.get(field)
    if(filter?.startsWith("eq.")&&url.pathname!=="/rest/v1/products")rows=rows.filter(r=>String(r[field])===filter.slice(3))
    if(filter?.startsWith("neq."))rows=rows.filter(r=>String(r[field])!==filter.slice(4))
  }
  const count=rows.length,offset=Number(url.searchParams.get("offset")||0)
  const limit=Number(url.searchParams.get("limit")||count)
  rows=rows.slice(offset,offset+limit)
  res.setHeader("Content-Range",rows.length?offset+"-"+(offset+rows.length-1)+"/"+count:"*/"+count)
  return json(req.headers.accept?.includes("vnd.pgrst.object")?(rows[0]??null):rows)
}
const server=createServer((req,res)=>serve(req,res).catch(()=>{res.writeHead(500).end()}))

const shop=base+"tools/waqia-connected/"
const networking=products.filter(p=>p.sku.startsWith("NET-"))
const brand={id:"00000002-aaaa-4abc-9abc-000000000001",name:"Waqia",is_active:true}
const masters=networking.map((p,i)=>({id:"00000001-aaaa-4abc-9abc-"+String(i+1).padStart(12,"0"),name:p.title.en,brand_id:brand.id,
  sku:p.sku,model_number:p.sku,business_category_id:p.category,sen_business_category:"Networking",
  slug:p.sku.toLowerCase(),status:"active",product_type:"simple",currency:"BDT",public_catalogue_visible:true,
  regular_price:5800+i*200,stock_status:"in_stock",created_at:new Date().toISOString()}))
masters.push({...masters[0],id:randomUUID(),sku:"NET-009",name:"Managed switch",product_type:"variable",slug:"managed-switch"})
const variants=["8-port","16-port"].map((name,i)=>({id:randomUUID(),sku:"NET-009-"+(i+1),product_id:masters.at(-1).id,
  status:"active",combination_key:name,regular_price:8400+i*400}))
const displays=catalogue?examples(categories[3].id):[]
if(catalogue){
  masters.unshift(...displays)
  masters.push({...displays[0],id:randomUUID(),name:"AOC private",sku:"PRIVATE-FIXTURE",public_catalogue_visible:false},
    {...displays[1],id:randomUUID(),name:"AOC inactive",sku:"INACTIVE-FIXTURE",status:"inactive"})
}
const demoQuote={id:"01111111-1111-4111-8111-111111111111",reference:"QT-DEMO-65",profile_id:users[3].id,
  profiles:users[3],company_name:users[3].company_name,currency:"BDT",created_at:new Date().toISOString(),status:"draft",subject:"Local lab equipment",
  quotation_request_items:[]}
if(commerce){
  const names=["Managed Ethernet Switch","Industrial PoE Injector","Fiber Media Converter","Wireless Access Point","SFP+ Transceiver","DIN Rail Power Supply","Rack Mount Patch Panel","USB Console Adapter"]
  for(let n=1;n<=100;n++){
    const name=names[(n-1)%names.length]+" · Series "+String(n).padStart(3,"0")
    const sku="LAB-"+String(n).padStart(3,"0")
    const id="00000007-aaaa-4abc-9abc-"+String(n).padStart(12,"0")
    masters.push({...masters[0],name,sku,id,model_number:sku,slug:sku.toLowerCase()})
    if(n<=65)demoQuote.quotation_request_items.push({id:randomUUID(),product_id:id,variation_id:null,quantity:n===1?350:n===2?160:200,
      product_name_snapshot:name,sku_snapshot:sku,currency:"BDT",unit_price:9999,discount_amount:0,tax_amount:0})
  }
}
const env={NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",NEXT_PUBLIC_SUPABASE_URL:mock}
for(const k of ["Path","SystemRoot","USERPROFILE","LOCALAPPDATA","HOME","TEMP","TMP","COMSPEC","PATHEXT","APPDATA"])
  if(process.env[k])env[k]=process.env[k]
if(enabled){
  const dir=newWorkspace()
  if(commerce){
    env.SEN_SZ_COMMERCE="office-v1"
    migrateCommerce(dir,dir)
  }
  if(catalogue)env.SEN_WAQIA_CATALOGUE="public-v1"
  Object.assign(env,{SEN_SHENZHEN_CUSTOMERS:"central-admin",SEN_SHENZHEN_TEST_DIR:dir,SEN_WAQIA_CONNECTED:"local-only",SEN_WAQIA_CATALOG_KEY:secret()})
  const stock=makeStock(markets.find(m=>m.id==="sz"))
  const actor={user:{id:users[0].id},profile:{...users[0],accountRole:"admin"}}
  if(usdOffice){
    env.SEN_WAQIA_USD_OFFICE="admin-v1"
    migrateUsdOffice(dir)
    previewStore(46335,appPort)
    masters.filter(p=>p.sku.startsWith("LAB-")).forEach((p,i)=>setProductUsd(dir,actor,{product:p.id,usd:String(30+i),usdRevision:"0"}))
    // Isolated copies of the approved product descriptions and USD list prices.
    for(const [id,sku,model_number,name,usd] of [
      ["00000001-aaaa-4abc-9abc-000000000167","SEN-WC-2402","AOC-STGN-i2S Rev 2.10","Supermicro AOC-STGN-i2S Rev 2.10 Dual-Port 10GbE SFP+ Server Network Adapter – Intel 82599ES PCIe 2.0 x8 NIC","42.00"],
      [sample,"SEN-INTEL-XL710-QDA2","XL710-QDA2","Intel XL710-QDA2 Dual-Port 40GbE QSFP+ Converged Network Adapter – PCIe 3.0 x8 Server NIC","98.00"]
    ]){
      masters.push({...masters[displays.length],id,sku,model_number,name,slug:id===sample?"intel-xl710-qda2-dual-port-40gbe-qsfp-converged-network-adapter-pcie-3-0-x8-server-nic":"supermicro-aoc-stgn-i2s-rev-2-10-dual-port-10gbe-sfp-server-network-adapter-intel-82599es-pcie-2-0-x8-nic"})
      setProductUsd(dir,actor,{product:id,usd,usdRevision:"0"})
    }
  }
  if(usdPreview){
    masters.push({...masters[displays.length],id:sample,sku:"SEN-INTEL-XL710-QDA2",model_number:"XL710-QDA2",
      name:"Intel XL710-QDA2 Dual-Port 40GbE QSFP+ Converged Network Adapter – PCIe 3.0 x8 Server NIC",
      short_description:"Dual-port 40GbE network adapter with a PCIe 3.0 x8 interface.",
      slug:"intel-xl710-qda2-dual-port-40gbe-qsfp-converged-network-adapter-pcie-3-0-x8-server-nic"})
    setPrice(dir,actor,{product:sample,variant:"",unit:"680",usd:"125.50",revision:"0",usdRevision:"0",available:"4",published:"1",expires:""})
    previewStore(46325,appPort)
  }
  if(commerce)masters.filter(p=>p.sku.startsWith("LAB-")).forEach((p,i)=>setPrice(dir,actor,{product:p.id,variant:"",unit:String(260+i*3.25),
    revision:"0",available:"500",published:"1",expires:""}))
  networking.forEach((p,i)=>setPrice(dir,actor,{product:masters[i+displays.length].id,variant:"",unit:stock[p.id].price==null?"":(stock[p.id].price/100).toFixed(2),
    revision:"0",available:String(stock[p.id].physical),published:"1",expires:""}))
  if(catalogue) {
    // The 24-inch model deliberately has no price row at all.
    for(const p of displays.filter(d=>d.model_number!=="24B2")){
      const available=p.model_number==="Q27G"
      setPrice(dir,actor,{product:p.id,variant:"",unit:available?"1280.00":"1799.00",revision:"0",
        available:available?"7":"0",published:"1",expires:"",copy:p.chinese})
    }
  }
  for (const asset of ["website","waqia/assets"])
    cpSync(base+"public/"+asset, shop+"public/"+asset,{recursive:true})
  if(!usdOffice)await mailbox(catalogue)
}
const children=[]
function launch(dir,port,extra){
  const child=spawn(process.execPath,[base+"node_modules/next/dist/bin/next","dev","--webpack","-H","127.0.0.1","-p",String(port)],
    {cwd:dir,env:{...env,...extra},stdio:"inherit",windowsHide:true})
  children.push(child)
  child.once("exit",()=>{server.close();for(const other of children)if(other!==child)other.kill();process.exit(1)})
}
server.listen(mockPort,"127.0.0.1",()=>{
  launch(base,appPort,{NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:appKey,SUPABASE_SECRET_KEY:appKey})
  if(usdOffice){console.log("Waqia USD local admin",start); return}
  if(enabled)launch(shop,catalogue?46322:46302,{SEN_CUSTOMER_EMAIL_CODE_KEY:secret(),SEN_CUSTOMER_PIN_KEY:secret(),SEN_CUSTOMER_EMAIL_FROM:"local@example.test",
    SEN_CUSTOMER_EMAIL_SMTP_HOST:"127.0.0.1",SEN_CUSTOMER_EMAIL_SMTP_PORT:catalogue?"46323":"46303"})
  console.log("SEN Admin",start,"Waqia",catalogue?"http://127.0.0.1:46322/":enabled?"http://127.0.0.1:46302/":"disabled")
})
