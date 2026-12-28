// Run only inside an offline disposable Linux container. No shared production volumes.
import {strict as assert} from "node:assert";
import {execFileSync,spawn} from "node:child_process";
import {readFileSync,existsSync} from "node:fs";
import {networkInterfaces} from "node:os";
import {randomUUID, randomBytes, createHmac} from "node:crypto";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import http from "node:http";
import tls from "node:tls";
import {initializePortal} from "./provision.mjs";
import {setPrice, adminPrices} from "../../lib/waqia/connected.mjs";
import {productionDirectory, transaction} from "../../lib/customers/shenzhen-db.mjs";
import {categories} from "../branch-pilot/catalog.mjs";
import {initial} from "../../lib/waqia/content.mjs";

assert(process.platform==="linux" && existsSync("/.dockerenv") && process.getuid()!==0);
assert.deepEqual(Object.keys(networkInterfaces()),["lo"]);
assert(readFileSync("/proc/mounts","utf8").includes(" /var/lib/sen-erp tmpfs "));
assert(!existsSync(productionDirectory));
const dir=initializePortal();
assert.throws(()=>initializePortal());
const user=randomUUID();
const actor={user:{id:user},profile:{id:user,full_name:"Test HQ",role:"admin",accountRole:"admin",status:"active",archived_at:null}};
const product=randomUUID();
const central={id:product,name:"Fiber gateway",model_number:"SZ-G",sku:"SZ-460",business_category_id:categories[0].id,product_type:"simple",status:"active",public_catalogue_visible:true};
const key=()=>randomBytes(32).toString("hex");
const appkey=key();
const env={PATH:process.env.PATH,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",SEN_WAQIA_CATALOG_KEY:key(),SEN_SHENZHEN_CUSTOMERS:"central-admin",SEN_WAQIA_CONNECTED:"portal-v1"};
const buyer="totally-local@offline.demo";
const host="shenzhenwaqia.sen.com.bd";
const admin="www.sen.com.bd";
const productWrite={product,variant:"",available:"12",published:"1",unit:"280.00",revision:"0",expires:""};
setPrice(dir,actor,productWrite);
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-keyout","/tmp/test.key","-out","/tmp/test.crt","-subj","/CN=localhost","-addext","subjectAltName=IP:127.0.0.1,DNS:localhost"],{stdio:"ignore"});
let pin="",mailCount=0;
const smtp=tls.createServer({key:readFileSync("/tmp/test.key"),cert:readFileSync("/tmp/test.crt")},s=>{
  let raw="",message=null,authenticated=false;
  const reply=line=>s.write(line+"\r\n");
  reply("220 localhost ESMTP");
  s.setEncoding("utf8");
  s.on("data",chunk=>{
    raw+=chunk;
    while(raw.includes("\r\n")){
      const i=raw.indexOf("\r\n"),line=raw.slice(0,i);raw=raw.slice(i+2);
      if(message!==null){
        if(line!=="."){message+=line;continue;}
        pin=message.match(/PIN is (\d{4})\./)?.[1];
        mailCount++;message=null;reply("250 OK");
      } else if (line.startsWith("EHLO")) reply("250-localhost\r\n250 AUTH PLAIN");
      else if(line.startsWith("AUTH PLAIN ")){authenticated=true;reply("235 OK");}
      else if(line.startsWith("RCPT TO:")){assert(authenticated && line.includes("<"+buyer+">"));reply("250 OK");}
      else if(line==="DATA"){message="";reply("354 Start");}
      else if(line==="QUIT")s.end("221 Bye\r\n");
      else reply("250 OK");
    }
  });
});
await once(smtp.listen(465,"127.0.0.1"),"listening");
const children=[];
const launch=(cwd,port,config)=>{
  const p=spawn(process.execPath,["/work/node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{cwd,env:{...env,...config},stdio:"inherit"});
  children.push(p);
  return p;
};
const jar=new Map();
async function request(path,data,site=host,extra={}){
  const body=data?new URLSearchParams(data).toString():null;
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:"127.0.0.1",port:site===admin?13101:13102,path,method:body?"POST":"GET",headers:{
      Host:site,"X-Forwarded-Proto":"https",Cookie:site===admin?"":[...jar].map(x=>x.join("=")).join("; "),
      ...(body?{Origin:"https://"+site,"content-type":"application/x-www-form-urlencoded","content-length":Buffer.byteLength(body)}:{}),...extra}},res=>{
      let txt="";
      res.setEncoding("utf8");
      res.on("data",c=>txt+=c);
      res.on("end",()=>{
        if(site===host)for(const c of res.headers["set-cookie"]||[]){
          const [n,v]=c.split(";")[0].split("=");
          if(n.startsWith("__Host-")){
            assert(/HttpOnly/i.test(c)&&/; Secure/i.test(c)&&/SameSite=lax/i.test(c)&&!c.includes("Domain="));
            if(v)jar.set(n,v);else jar.delete(n);
          }
        }
        resolve({txt,status:res.statusCode,to:res.headers.location,visible:txt.replace(/<script[^]*?<\/script>/g,"").replace(/<[^>]*>/g," ").replace(/\s+/g," ")});
      });
    });
    req.on("error",reject);
    req.setTimeout(120000,()=>req.destroy(new Error("timeout")));
    req.end(body);
  });
}
async function ready(site,child){
  for(let n=0;n<190;n++){
    if(child.exitCode!=null || child.signalCode) throw Error("Server failed to start");
    try{await request("/favicon.ico",null,site);return;}catch{await delay(250);}
  }
  throw Error("timeout");
}
const enc=data=>Buffer.from(JSON.stringify(data)).toString("base64url");
const now=Math.floor(Date.now()/1000);
const testUser={id:user,aud:"authenticated",role:"authenticated",email:"hq@offline.demo",user_metadata:{},app_metadata:{}};
const jwt=enc({alg:"HS256",typ:"JWT"})+"."+enc({sub:user,aud:testUser.aud,role:testUser.role,iat:now,exp:now+3600,session_id:randomUUID(),iss:"http://127.0.0.1:19092/auth/v1"});
const access=jwt+"."+createHmac("sha256",key()).update(jwt).digest("base64url");
const hqHeaders={Cookie:"sb-127-auth-token=base64-"+enc({access_token:access,refresh_token:key(),expires_in:3600,expires_at:now+3600,user:testUser,token_type:"bearer"})};
const db=http.createServer((req,res)=>{
  const path=new URL(req.url,"http://127.0.0.1").pathname;
  const send=body=>res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify(body));
  const hq=req.headers.authorization==="Bearer "+access;
  if(hq && path==="/auth/v1/user")return send(testUser);
  if(hq && path==="/rest/v1/profiles")return send([{...actor.profile,email:testUser.email}]);
  if(hq && path==="/rest/v1/rpc/current_sen_portal_role")return send("admin");
  if(["admin_unviewed_work_counts","admin_monthly_work_counts"].includes(path.split("/rpc/")[1]))return send({});
  if(path==="/rest/v1/rpc/can_edit_waqia_website")return send(hq);
  if(path==="/rest/v1/rpc/effective_permissions_for_profile")return send([]);
  if(path==="/rest/v1/rpc/published_waqia_website" && req.method==="POST")
    return send({...initial,identity:{...initial.identity,name:{...initial.identity.name,en:"Local publication"}}});
  if(req.method!=="GET" && req.method!=="HEAD"){
    console.error("Blocked unexpected write",path);process.exit(2);
  }
  if(path==="/rest/v1/products")return send([central]);
  if(path==="/rest/v1/business_categories")return send(categories.map((c,i)=>({...c,is_active:true,archived_at:null,sort_order:i,theme_color:'#0751ac'})));
  return send([]);
});
await once(db.listen(19092,"127.0.0.1"),"listening");
const shopConfig={
  NODE_EXTRA_CA_CERTS:"/tmp/test.crt",SEN_CUSTOMER_PIN_KEY:key(),SEN_CUSTOMER_EMAIL_CODE_KEY:key(),
  SEN_CUSTOMER_EMAIL_FROM:"mailbox@offline.demo",SEN_CUSTOMER_EMAIL_SMTP_HOST:"127.0.0.1",
  SEN_CUSTOMER_EMAIL_SMTP_PORT:"465",SEN_CUSTOMER_EMAIL_SMTP_USER:"isolated",SEN_CUSTOMER_EMAIL_SMTP_PASSWORD:key()
};
let fixture;
try {
  if(process.argv[2]==="--shop-only"){
    const {offers}=await import("../../lib/waqia/connected.mjs");
    const {website}=await import("../../lib/waqia/banners.mjs");
    fixture=http.createServer((req,res)=>{
      assert.equal(req.headers.authorization,"Bearer "+env.SEN_WAQIA_CATALOG_KEY);
      const item={...central,product,variant:"",category:categories[0].id};
      const content=website(initial,categories);
      res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({items:offers(dir,[item]),categories,content}));
    });
    await once(fixture.listen(13101,"127.0.0.1"),"listening");
  } else {
    const centralConfig={NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:19092",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"synthetic-ci-public-key",SUPABASE_SECRET_KEY:appkey};
    const hq=launch("/work",13101,centralConfig);
    await ready(admin,hq);
    assert.equal((await request("/api/waqia/connected",null,admin)).status,404);
    assert.equal((await request("/api/waqia/connected",null,admin,{Host:"127.0.0.1:13101"})).status,404);
    const result=await request("/api/waqia/connected",null,admin,{Host:"127.0.0.1:13101",Authorization:"Bearer "+env.SEN_WAQIA_CATALOG_KEY});
    assert.equal(result.status,200);
    assert.equal(JSON.parse(result.txt).content.identity.name.en,"Local publication");
    assert(!result.txt.includes("regular_price")&&!result.txt.includes("BDT"));
    console.log("PASS SEN private catalogue, public content, no BDT or anonymous access");
  }
  const web=launch("/work/tools/waqia-connected",13102,shopConfig);
  await ready(host,web);
  const page=await request("/login?lang=en");
  assert.equal(page.status,200);
  assert(!page.txt.includes("Open local inbox")&&!page.txt.includes(env.SEN_WAQIA_CATALOG_KEY));
  assert.equal((await request("/login",null,host,{Host:"wrong.demo"})).status,403);
  const auth=data=>request("/auth?lang=en",data);
  assert.equal((await request("/auth",{op:"start",email:buyer},host,{origin:"https://other.demo"})).status,403);
  assert((await auth({op:"start",email:"buyer@example.test"})).to.includes("error=email"));
  const start=await auth({op:"start",email:buyer});
  assert.equal(start.status,303);
  assert.equal(mailCount,1);
  assert(pin&&jar.has("__Host-sz_waqia_verification"));
  assert((await auth({op:"verify",pin:pin==="1111"?"2222":"1111"})).to.includes("error=pin"));
  assert((await auth({op:"verify",pin})).to.startsWith("https://"+host+"/account?"));
  assert(jar.has("__Host-sz_waqia_customer"));
  const profile=await request("/account?lang=en");
  assert(profile.visible.includes(buyer));
  const quote=await request("/quote?lang=en&item=SZ-460");
  assert(quote.visible.includes("CNY 280.00"));
  const token=quote.txt.match(/name="request" value="([\w-]+)"/)?.[1];
  assert(token);
  const order=await request("/submit?lang=en",{item:product+":1",request:token,quantity:"2"});
  assert(order.to.includes("submitted"));
  assert((await request("/account?lang=en")).visible.includes("560.00"));
  const record=transaction(dir,false,db=>db.prepare("SELECT c.id,c.email,q.id AS ref FROM contacts c JOIN quotes q ON q.customer=c.id WHERE c.site=q.site").get());
  assert.equal(record.email,buyer);
  const {detail,save}=await import("../../lib/customers/shenzhen-register.ts");
  assert.equal(detail(dir,actor,record.id).quotes[0].id,record.ref);
  const change={id:record.id,op:"approve",revision:"2",ref:record.ref};
  if(fixture)save(dir,actor,change);
  else {
    const path="/admin/branch-customers";
    const panel=await request(path+"?portal=1&id="+record.id,null,admin,hqHeaders);
    assert(panel.visible.includes(buyer)&&panel.visible.includes(record.ref),"HQ panel "+panel.status+" "+panel.visible.slice(-125));
    const denied=await request(path+"?portal=1&id="+record.id,null,admin);
    assert(!denied.txt.includes(buyer)&&!denied.txt.includes(record.ref));
    const directory=await request(path+"?portal=1",null,admin,hqHeaders);
    assert(directory.txt.includes(record.id)&&directory.visible.includes("Website customers"));
    const pricePage=await request(path+"/prices",null,admin,hqHeaders);
    assert(pricePage.visible.includes("SZ-460"),"HQ pricing "+pricePage.status+" "+pricePage.visible.slice(-150));
    const update=await request(path+"/prices/update",{...productWrite,unit:"295.00",revision:"1",return:"list"},admin,hqHeaders);
    assert(update.to?.includes("result=saved"));
    assert((await request("/products?q=SZ-460&lang=en")).visible.includes("CNY 295.00"));
    const reply=await request(path+"/update?portal=1",change,admin,hqHeaders);
    assert(reply.to?.includes("portal=1")&&reply.to.includes("saved=approve"));
    assert((await request("/account?lang=en")).visible.includes("560.00"));
    console.log("PASS HQ admin over HTTP: identity, price change, approval, unchanged prior quote");
  }
  assert((await request("/account?lang=en")).visible.includes("Approved"));
  assert.equal(adminPrices(dir,actor).size,1);
  await auth({op:"logout"});
  assert.equal((await request("/account")).status,307);
  await auth({op:"start",email:buyer});
  assert.equal(mailCount,1);
  assert((await auth({op:"verify",pin})).to.includes("/account?"));
  // A verified PIN reset from a second browser revokes the first browser's login.
  const cookie="__Host-sz_waqia_customer";
  const previous=jar.get(cookie);
  assert(previous);
  jar.clear();
  await auth({op:"start",email:buyer});
  const wrong=pin==="1111"?"2222":"1111";
  for(let i=0;i<5;i++) assert((await auth({op:"verify",pin:wrong})).to.includes("error=pin"));
  assert((await auth({op:"verify",pin})).to.includes("error=pin"));
  await auth({op:"resend"});
  assert.equal(mailCount,2);
  assert((await auth({op:"verify",pin})).to.includes("/account?"));
  assert.equal((await request("/account",null,host,{Cookie:cookie+"="+previous})).status,307);
  assert((await request("/account?lang=en")).visible.includes("560.00"));
  if(!fixture){
    const path="/admin/branch-customers/update?portal=1";
    const archive=await request(path,{op:"archive",id:record.id,revision:"3"},admin,hqHeaders);
    assert(archive.to?.includes("saved=archive"));
    assert.equal((await request("/account")).status,307);
    const restore=await request(path,{op:"restore",id:record.id,revision:"4"},admin,hqHeaders);
    assert(restore.to?.includes("saved=restore"));
    assert.equal((await request("/account")).status,307);
    console.log("PASS HQ archive and restore do not reactivate previous sessions");
  }
  console.log("PASS failed PIN lockout, TLS mail reset, prior session revoked and quote preserved");
  assert(!existsSync(productionDirectory));
  if(!fixture && process.argv.includes("--include-off")){
    const hq=children[0];
    const done=once(hq,"exit");
    hq.kill();
    await done;
    const off=launch("/work",13101,{SEN_WAQIA_CONNECTED:"",SEN_WAQIA_CATALOG_KEY:"",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:19092",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"synthetic-ci-public-key",SUPABASE_SECRET_KEY:appkey});
    await ready(admin,off);
    for(const url of ["/admin/branch-customers?portal=1","/admin/branch-customers/prices","/api/waqia/connected"]){
      const disabled=await request(url,null,admin,hqHeaders);
      assert(!disabled.txt.includes(record.ref)&&!disabled.txt.includes(buyer)&&!disabled.txt.includes("SZ-460"));
      assert(disabled.status===404||disabled.txt.includes("NEXT_HTTP_ERROR_FALLBACK;404"));
    }
    assert.equal((await request("/login",null,admin)).status,200);
    console.log("PASS disabled mode: private pages and endpoint hidden, SEN login available");
  }
  console.log("PASS production portal: TLS SMTP, registration, secure cookies, wrong PIN, sign-in, CNY, HQ quote approval, logout, re-login, legacy register untouched");
} finally {
  for(const p of children)p.kill();
  db.closeAllConnections();db.close();smtp.close();fixture?.close();
}
