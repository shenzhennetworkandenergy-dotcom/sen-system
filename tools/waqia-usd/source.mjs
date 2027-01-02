import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const origin="https://www.sen.com.bd";
const snapshot=fileURLToPath(new URL("./local-data/categories.json",import.meta.url));
const validSlug=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9_-]*$/i.test(s)&&!["constructor","prototype","__proto__"].includes(s);
const decode=s=>s.replace(/&amp;/g,"&").replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g," ").trim();
const english=s=>typeof s==="string"?s.replace(/[\u0980-\u09ff\u3400-\u9fff]/g,"").replace(/\s+/g," ").trim():"";

// The existing public Waqia API provides stable category IDs, names, taglines
// and display order. SEN's public product filter supplies their URL slugs.
export function publicLinks(html){
  const nav=html.match(/<nav\b[^>]*aria-label="Product categories"[^>]*>([\s\S]*?)<\/nav>/)?.[1]||"";
  const links=new Map();
  for(const match of nav.matchAll(/<a\b[^>]*href="\/products\?category=([^"]+)"[^>]*>\s*<span>([^<]+)<\/span>/g)){
    if(validSlug(match[1]))links.set(decode(match[2]),match[1]);
  }
  return links;
}

export function published(slides,previous=[],links=new Map()){
  if(!Array.isArray(slides))throw Error("SEN did not return a category list");
  const ids=new Set(),keys=new Set();
  return slides.map(row=>{
    const id=row.id;
    if(typeof id!=="string"||!/^[a-z0-9-]+$/i.test(id)||ids.has(id))throw Error("Invalid category ID");
    const saved=previous.find(c=>c.id===id);
    const slug=links.get(row.title?.en)||saved?.slug||("category-"+id);
    if(!validSlug(slug)||keys.has(slug))throw Error("Ambiguous category");
    ids.add(id);keys.add(slug);
    const name=english(row.title?.en)||slug.replaceAll("-"," ");
    return {id,slug,name,tagline:english(row.subtitle?.en)};
  });
}

async function read(path){
  const response=await fetch(origin+path,{redirect:"error",signal:AbortSignal.timeout(8500)});
  if(!response.ok)throw Error("SEN publication unavailable");
  return response;
}

export function centralCategories(){
  let list=[],checked=0,pending,lastGood=0;
  try{
    const saved=JSON.parse(readFileSync(snapshot,"utf8"));
    if(saved.list.every(row=>validSlug(row.slug)&&row.id&&row.name)){
      list=saved.list;lastGood=saved.lastGood;
    }
  }catch{}
  async function refresh(){
    try{
      const {slides}=await (await read("/api/waqia")).json();
      let links=new Map();
      const changed=slides.some(s=>!list.some(c=>c.id===s.id&&c.name===s.title?.en&&!c.slug.startsWith("category-")));
      if(changed||!lastGood){
        try{links=publicLinks(await (await read("/products")).text())}catch{}
      }
      // A transport failure in SEN's category query can also produce an empty array.
      // Verify an empty publication independently before discarding the last good list.
      if(!slides.length&&list.length){
        const html=await (await read("/products")).text();
        if(!html.includes('aria-label="Product categories"')||publicLinks(html).size)throw Error("Publication incomplete");
      }
      list=published(slides,list,links);
      lastGood=Date.now();
      writeFileSync(snapshot,JSON.stringify({lastGood,list}));
      console.log("SEN published categories",list.length,"matched links",list.filter(c=>!c.slug.startsWith("category-")).length);
    }catch{console.warn("Keeping the last verified SEN publication")}
    finally{checked=Date.now();pending=null}
  }
  function update(){if(!pending&&Date.now()-checked>45000)pending=refresh();return pending}
  update();
  return async()=>{
    const running=update();
    if(running&&!lastGood)await running;
    if(!lastGood)throw Error("Waiting for categories");
    return {list,lastGood};
  };
}
