import {createHash} from "node:crypto";
import approved from "./reviewed-photos.json" with {type:"json"};
import {initial} from "../waqia/content.mjs";

const editorial=new Map([
  ["zebra-zt410-industrial-barcode-label-printer-300-dpi-thermal-transfer-direct-thermal-4-inch-industrial-printer",["Zebra ZT410","300 dpi industrial barcode printer"]],
  ["panasonic-wv-x6533lns-2mp-40x-ir-ptz-network-camera-heavy-salt-damage-resistance",["Panasonic WV-X6533LNS","40× optical zoom PTZ network camera"]],
  ["uni-t-ut39c-digital-multimeter-4000-counts-temperature-frequency-and-non-contact-voltage-detection",["UNI-T UT39C+","4,000-count digital multimeter"]],
  ["omron-cp1l-em30dt1-d-30-point-ethernet-plc-pnp-output",["Omron CP1L-EM30DT1-D","30-point Ethernet PLC"]],
  ["gic-dma220-sm800-digital-supply-monitoring-relay-85-500v-ac",["GIC DMA220 SM800","Digital supply monitoring relay"]],
  ["intel-xl710-qda2-dual-port-40gbe-qsfp-converged-network-adapter-pcie-3-0-x8-server-nic",["Intel XL710-QDA2","Dual-port 40GbE network adapter"]],
  ["machinist-ts-m600-4-heatpipe-silent-cpu-air-cooler-intel-lga1151-lga1200-lga1700",["MACHINIST TS-M600","Four-heatpipe CPU air cooler"]],
  ["k-rcher-wd-1s-classic-18l-wet-and-dry-vacuum-cleaner-1300w-rated-stainless-steel-tank-and-dust-bag",["Kärcher WD 1s Classic","18 L wet and dry vacuum cleaner"]]
]);
const ranks=new Map([...editorial.keys()].map((key,i)=>[key,i]));
const articles=Object.fromEntries(["about","news","services","responsibility"].map(group=>[group,
  initial[group].map(a=>({title:a.title.en,body:a.body.en}))]));
const {email,phone,address}=initial.contact;
const contact={email,phone,address:address.en};

export const productKey=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9_-]{0,179}$/.test(s)&&!["constructor","prototype","__proto__"].includes(s);
export const hasReview=id=>productKey(id)&&Object.hasOwn(approved,id);
export const matchesReview=(id,bytes)=>hasReview(id)&&createHash("sha256").update(bytes).digest("hex")===approved[id];
const first=row=>Array.isArray(row)?row[0]:row;
const english=(s,max=260)=>{
  const text=String(s??"").replace(/<[^>]*>/g," ").replace(/&(?:nbsp|#160);/gi," ").replaceAll("&amp;","&").replace(/\s+/g," ").trim();
  if(/[\u0980-\u09ff\u3400-\u9fff৳¥￥]|\b(?:BDT|RMB|CNY|taka|yuan)\b/i.test(text))return "";
  return text.slice(0,max);
};
export function visibleProduct(p){
  if(!p||!productKey(p.slug)||p.status!=="active"||p.public_catalogue_visible!==true||p.archived_at!==null)return false;
  const cat=first(p.category);
  return !p.business_category_id||!!(cat?.is_active&&cat.archived_at===null&&productKey(cat.slug));
}

export function catalogue(rows,prices=new Map()){
  const items=[];
  for(const p of rows){
    if(!visibleProduct(p))continue;
    const id=p.slug,brand=english(first(p.brands)?.name,80);
    const model=english(p.model_number,80);
    const name=english(p.name)||[brand,model].filter(Boolean).join(" ")||id.replaceAll("-"," ");
    const cat=first(p.category)?.slug??"others";
    const desc=english(p.short_description,1500)||name;
    const [short,summary]=editorial.get(id)??[model&&!brand.toLowerCase().includes(model.toLowerCase())?
      (model.toLowerCase().startsWith(brand.toLowerCase())?model:[brand,model].filter(Boolean).join(" ")):name,
      model?name:desc===name?brand:desc];
    const item={id,brand,name,cat,desc,short,summary};
    const cents=prices.get(p.id)?.cents;
    if(Number.isSafeInteger(cents)&&cents>0&&cents<=9999999999)item.usdCents=cents;
    if(hasReview(id))item.image="/api/waqia-usd/photo/"+id;
    items.push(item);
  }
  const rank=p=>ranks.get(p.id)??(p.image?10:11);
  items.sort((a,b)=>rank(a)-rank(b));
  return {items,articles,contact};
}
