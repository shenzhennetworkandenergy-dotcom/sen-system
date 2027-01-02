import "./prepare-vendor.mjs";
import {localStore,serveEditor,slideFiles} from "./admin.mjs";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { initial } from "../../lib/waqia/content.mjs";
import { productDetails } from "../../lib/waqia-usd/product-details.mjs";
import { storeFiles, storePath } from "../../lib/waqia-usd/site.mjs";
import { priceSheet } from "./prices.mjs";

import { centralCategories } from "./source.mjs";
const here=fileURLToPath(new URL(".",import.meta.url));
const local=join(here,"local-data");
const media=join(here,"../../public");
const data=JSON.parse(readFileSync(join(local,"items.json"),"utf8"));
const files=slideFiles(media);
const types={html:"text/html; charset=utf-8",css:"text/css",js:"text/javascript",mjs:"text/javascript",svg:"image/svg+xml",webp:"image/webp",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",woff2:"font/woff2",avif:"image/avif"};
for(const file of [...storeFiles,"prices.mjs","review.html","review.mjs"]) files.set(storePath(file),join(here,file));
for(const file of ["manrope-latin.woff2","wireless.webp","shenzhen.webp","networking.webp","semiconductors.webp","industrial-components.webp","energy.webp","medical-equipment.webp"]) files.set("/media/"+file,join(media,"waqia/assets",file));
files.set("/media/automation.webp",join(media,"website/automation.webp"));
const items=data.map(({photo,id,brand,name,cat,desc,short,summary,usdCents})=>{
  const item={id,brand,name,cat,desc,short,summary,usdCents};
  if(!/^[a-zA-Z0-9_-]+$/.test(item.id))throw Error("Invalid catalogue key");
  if(!photo)return item;
  if(!/^[\w-]+\.(png|jpe?g|webp|avif)$/.test(photo))throw Error("Invalid photo name");
  const file=join(local,"photos",photo);
  if(!existsSync(file))return item;
  const image="/photo/"+photo;
  files.set(image,file);
  return {...item,image};
});
const articles = Object.fromEntries(["about","news","services","responsibility"].map(group=>[group,
  initial[group].map(a=>({title:a.title.en,body:a.body.en}))]));
const {email,phone,address}=initial.contact;
const template=priceSheet(items);
export function startPreview({port=46455,categories=centralCategories(),slides=localStore(join(local,"slides.json")),reviewPrices=true}={}){
  const store=JSON.stringify({items,articles,contact:{email,phone,address:address.en},reviewPrices});
  const host="127.0.0.1";
  const editor=serveEditor({media,types,store:slides,categories,port:port+1});
  const shop=createServer(async(req,res)=>{
    const respond=(status,type,body)=>{
      res.writeHead(status,{"Content-Type":type,"X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
        "Cache-Control":type.startsWith("image/")?"private, max-age=3600":"no-store",
        "Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});
      res.end(req.method==="HEAD"?undefined:body);
    };
    if(req.headers.host!==host+":"+port || !["HEAD","GET"].includes(req.method))return respond(403,"text/plain","Local preview only");
    const url=req.url.split("?")[0];
    if(url==="/categories.json"||url==="/api/waqia-usd"){
      try{return respond(200,"application/json",JSON.stringify(slides.published(await categories())))}
      catch{return respond(503,"text/plain","SEN publication unavailable")}
    }
    if(url==="/catalog.json"){
      const slug=new URL(req.url,"http://"+host).searchParams.get("product");
      if(slug===null)return respond(200,"application/json",store);
      const item=data.find(p=>p.id===slug);
      const details=item&&productDetails({...item,slug,brands:{name:item.brand},
        status:"active",public_catalogue_visible:true,archived_at:null});
      return details?respond(200,"application/json",JSON.stringify(details)):respond(404,"text/plain","Not found");
    }
    if(url==="/prices.csv"){
      res.setHeader("Content-Disposition",'attachment; filename="Waqia-USD-Prices.csv"');
      return respond(200,"text/csv; charset=utf-8",template);
    }
    const file=files.get(url==="/"?"/index.html":url);
    if(!file||!existsSync(file))return respond(404,"text/plain","Not found");
    respond(200,types[file.split(".").pop()],readFileSync(file));
  }).listen(port,host,()=>console.log(`Local Waqia review http://${host}:${port} with ${items.length} products`));
  return {editor,shop};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)startPreview();
