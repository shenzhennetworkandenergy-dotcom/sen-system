// Stage the browser modules shared by the editor, local review and public host.
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {storeFiles} from "../../lib/waqia-usd/site.mjs";
const storefront=new URL("../../public/waqia-usd/store/",import.meta.url);
mkdirSync(storefront,{recursive:true});
for(const name of storeFiles)copyFileSync(new URL(name,import.meta.url),new URL(name,storefront));
const source=new URL("./node_modules/three/",import.meta.url);
const target=new URL("../../public/waqia-usd/vendor/",import.meta.url);
mkdirSync(target,{recursive:true});
for(const name of ["three.module.min.js","three.core.min.js","LICENSE"]){
  copyFileSync(new URL(name==="LICENSE"?name:"build/"+name,source),new URL(name,target));
}
for(const key of ["geometries/RoundedBoxGeometry","environments/RoomEnvironment"]){
  const code=readFileSync(new URL("examples/jsm/"+key+".js",source),"utf8");
  writeFileSync(new URL(key.split("/")[1]+".mjs",target),code.replaceAll("from 'three'","from './three.module.min.js'"));
}
