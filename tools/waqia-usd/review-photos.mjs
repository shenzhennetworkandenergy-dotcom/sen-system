// Offline step for a human-reviewed, product-only photo set. Never run during the build.
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";

const source=new URL("./local-data/",import.meta.url);
const items=JSON.parse(readFileSync(new URL("items.json",source),"utf8"));
const approved={};
for(const item of items.filter(x=>x.photo).sort((a,b)=>a.id.localeCompare(b.id,"en"))){
  if(!/^[a-z0-9][a-z0-9_-]{0,179}$/.test(item.id)||!/^[-\w]+\.(?:png|webp|jpg)$/.test(item.photo)||Object.hasOwn(approved,item.id))throw Error("Invalid review entry");
  const bytes=readFileSync(new URL("photos/"+item.photo,source));
  approved[item.id]=createHash("sha256").update(bytes).digest("hex");
}
writeFileSync(new URL("../../lib/waqia-usd/reviewed-photos.json",import.meta.url),JSON.stringify(approved,null,2)+"\n");
console.log("Review manifest created for",Object.keys(approved).length,"products");
