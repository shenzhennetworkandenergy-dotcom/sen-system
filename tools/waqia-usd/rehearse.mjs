// Local-only production rehearsal. No real accounts, credentials or live writes.
import {createServer,request} from "node:http";
import {readFileSync,existsSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {localStore,serveEditor} from "./admin.mjs";
import {fresh} from "../../lib/waqia-usd/state.mjs";
import {usdDestination} from "../../lib/waqia-usd/site.mjs";

const host="127.0.0.1",port=46565,dbPort=19092,appPort=46567;
const media=fileURLToPath(new URL("../../public/",import.meta.url));
const local=fileURLToPath(new URL("./local-data/",import.meta.url));
const load=file=>JSON.parse(readFileSync(join(local,file),"utf8"));
const snapshot=load("categories.json");
const cats=snapshot.list.map(c=>({...c,is_active:true,archived_at:null,theme_color:"#163B73"}));
const slidePath=join(local,"rehearsal-slides.json");
if(!existsSync(slidePath)){
  const baseline=cats.filter(c=>c.settings).map(c=>[c.id,{...fresh(),draft:c.settings,published:c.settings}]);
  writeFileSync(slidePath,JSON.stringify(baseline),{flag:"wx"});
}
const store=localStore(slidePath);
const photos=new Map();
const rows=load("items.json").map((item,i)=>{
  const category=cats.find(c=>c.slug===item.cat)??null;
  const id="fixture-"+i;
  if(item.photo&&/^\d+\.(?:webp|png|jpg)$/.test(item.photo))photos.set(id,item.photo);
  return {id,slug:item.id,status:"active",public_catalogue_visible:true,archived_at:null,
    business_category_id:category?.id??null,category,name:item.name,short_description:item.desc,
    model_number:item.short,brands:{name:item.brand}};
}).sort((a,b)=>a.slug<b.slug?-1:a.slug>b.slug?1:0);
const db=createServer((req,res)=>{
  const url=new URL(req.url,"http://"+host);
  const q=url.searchParams;
  const send=(body,status=200,type="application/json")=>{
    res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store"});
    res.end(Buffer.isBuffer(body)?body:JSON.stringify(body));
  };
  if(req.headers.host!==host+":"+dbPort||req.method!=="GET")return send({},403);
  if(url.pathname==="/rest/v1/business_categories")return send(cats);
  if(url.pathname==="/rest/v1/waqia_usd_slides"){
    return send(store.published(snapshot).list.filter(c=>c.settings).map(c=>({category_id:c.id,published:c.settings})));
  }
  if(url.pathname==="/rest/v1/products"){
    if(q.get("status")!=="eq.active"||q.get("public_catalogue_visible")!=="eq.true"||q.get("archived_at")!=="is.null")return send({},400);
    const slug=q.get("slug");
    const page=rows.filter(p=>!slug||(slug.startsWith("gt.")?p.slug>slug.slice(3):"eq."+p.slug===slug));
    if(req.headers.accept?.includes("vnd.pgrst.object"))return send(page[0]??null);
    return send(page.slice(0,Number(q.get("limit"))||rows.length));
  }
  if(url.pathname==="/rest/v1/product_media"){
    if(q.get("visibility")!=="eq.public"||q.get("media_type")!=="eq.image")return send({},400);
    const id=q.get("product_id")?.slice(3);
    return send(photos.has(id)?[{storage_path:id+"/"+photos.get(id)}]:[]);
  }
  if(url.pathname.startsWith("/storage/v1/object/product-media/")){
    const [id,photo]=url.pathname.split("/").slice(-2);
    if(photos.has(id)&&photos.get(id)===photo)return send(readFileSync(join(local,"photos",photo)),200,"application/octet-stream");
  }
  send({},404);
});
await new Promise(resolve=>db.listen(dbPort,host,resolve));
const app=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-p",String(appPort),"-H",host],{
  stdio:"inherit",windowsHide:true,
  env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,HOME:process.env.HOME,
    NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",NEXT_PUBLIC_SUPABASE_URL:"http://"+host+":"+dbPort,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"synthetic-ci-public-key",SUPABASE_SECRET_KEY:"synthetic-ci-admin-key"}
});
app.on("exit",code=>process.exit(code??1));
process.on("exit",()=>{if(app.exitCode===null)app.kill()});
process.on("SIGINT",()=>process.exit(0));
process.on("SIGTERM",()=>process.exit(0));
const types={html:"text/html; charset=utf-8",css:"text/css",js:"text/javascript",mjs:"text/javascript",png:"image/png",woff2:"font/woff2"};
serveEditor({media,types,store,categories:async()=>snapshot,port:port+1});
createServer((req,res)=>{
  const path=req.url.split("?")[0];
  if(req.headers.host!==host+":"+port||!usdDestination(path,req.method)){
    res.writeHead(404);res.end();return;
  }
  const headers={host:"waqia.sen.com.bd"};
  if(req.headers["if-none-match"])headers["if-none-match"]=req.headers["if-none-match"];
  const proxy=request({host,port:appPort,path:req.url,method:req.method,headers},r=>{
    res.writeHead(r.statusCode,{...r.headers,"X-Robots-Tag":"noindex, nofollow"});r.pipe(res);
  });
  proxy.on("error",()=>{res.writeHead(503);res.end("Local site is starting. Refresh in a few seconds.")});
  proxy.end();
}).listen(port,host,()=>console.log("Read-only storefront http://"+host+":"+port));
