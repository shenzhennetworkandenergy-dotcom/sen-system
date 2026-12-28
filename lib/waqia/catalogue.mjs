// Only project public text and technical fields. Never pass a master row to the storefront.
const sensitive = /amount|payment|rate_bdt|dealer|profit|selling|retail|sales?|wholesale|price|pricing|currency|discount|cost|msrp|mrp|margin|supplier|procurement|internal|private|notes?|stock|warehouse|balance|purchase|contact|email|phone_number|bdt|taka|মূল্য|দাম|টাকা|进价|价格|库存|成本/i;
const monetary = /(?:BDT|৳|টাকা|(?:^|[^\p{L}])tk\.?\s*(?=[:=]?\s*\p{N})|\p{N}\s*tk\b|\btaka\b|\b(?:RMB|CNY|USD|EUR)\b|[¥￥$€£]|(?:price|pricing|mrp|amount|unit\s*cost|মূল্য|দাম|售价|价格)\s*[:：=]?\s*\p{N})/iu;

export function publicText(value,limit=2000) {
  if (!["string","number","boolean"].includes(typeof value)) return "";
  return String(value).normalize("NFKC")
    .replace(/<\s*(script|style|iframe|object)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi,"")
    .replace(/<\/?(?:br|li|p|div|h[1-6]|tr)\b[^>]*>/gi,"\n").replace(/<[^>]*>/g," ")
    .replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>{
      const i=n.toLowerCase().startsWith("x")?parseInt(n.slice(1),16):Number(n);
      return i>0 && i<=0x10ffff ? String.fromCodePoint(i) : "";
    }).replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"')
    .replace(/[\u200B-\u200F\uFEFF]/g,"").split(/\r?\n/).map(v=>v.trim().replace(/\s+/g," "))
    .filter(v=>v&&!monetary.test(v)&&!/[<>]/.test(v)).join("\n").slice(0,limit);
}
export const translations={
  display_size:"屏幕尺寸",screen_size:"屏幕尺寸",panel:"面板类型",panel_type:"面板类型",resolution:"分辨率",refresh_rate:"刷新率",
  response_time:"响应时间",brightness:"亮度",contrast_ratio:"对比度",viewing_angle:"可视角度",aspect_ratio:"宽高比",
  inputs:"输入接口",interface:"接口",ports:"端口",port_count:"端口数量",speed:"速率",network_speed:"网络速率",
  display:"显示屏",frequency:"频率",bandwidth:"带宽",wavelength:"波长",connector:"连接器",cable_length:"线缆长度",
  data_rate:"数据速率",transmission_distance:"传输距离",range:"范围",wireless_standard:"无线标准",antenna:"天线",
  protocol:"协议",standards:"标准",dimensions:"尺寸",weight:"重量",length:"长度",width:"宽度",height:"高度",
  material:"材质",color:"颜色",colour:"颜色",size:"尺寸",capacity:"容量",power:"功率",power_supply:"电源",voltage:"电压",
  current:"电流",battery:"电池",memory:"内存",storage:"存储",cpu:"处理器",processor:"处理器",ram:"内存",mounting:"安装方式",
  operating_temperature:"工作温度",compatibility:"兼容性",certification:"认证",warranty:"保修",origin:"原产地",
  manufacturer:"制造商",brand:"品牌",model:"型号",type:"类型",variant:"规格",features:"产品特点",fabric:"面料",
};
const vocabulary=[
  ["Full HD","全高清"],["gaming monitor","电竞显示器"],["computer monitor","电脑显示器"],["monitor","显示器"],["managed switch","网管交换机"],
  ["wireless router","无线路由器"],["ethernet switch","以太网交换机"],["active optical cable","有源光缆"],
  ["power supply","电源"],["network switch","网络交换机"],["router","路由器"],["server","服务器"],
  ["fiber optic","光纤"],["cable","线缆"],["adapter","适配器"],["converter","转换器"],["transceiver","收发器"],["single mode","单模"],["multimode","多模"],["access point","无线接入点"],["black","黑色"],["white","白色"],["China","中国"],["year","年"],["years","年"],
  ["inches","英寸"],["inch","英寸"],["port","端口"],["ports","端口"],["yes","是"],["no","否"],
];
export function chineseTerms(text) {
  return vocabulary.reduce((out,[term,zh])=>out.replace(new RegExp("\\b"+term+"\\b","gi"),zh),text);
}
export function specRows(specifications) {
  if (!specifications || typeof specifications!=="object" || Array.isArray(specifications)) return [];
  const result=[];
  for (const [key,raw] of Object.entries(specifications)) {
    if (sensitive.test(key) || key.startsWith("_") || key.startsWith("zh_")) continue;
    const label=publicText(key.replaceAll("_"," "),80);
    const value=publicText(Array.isArray(raw)?raw.filter(v=>typeof v==="string"||typeof v==="number").join(", "):raw,480);
    if (!value||!label||monetary.test(label)) continue;
    const id=label.toLowerCase().replace(/[\s-]+/g,"_");
    const zh=Object.hasOwn(translations,id)?translations[id]:label;
    result.push([label.charAt(0).toUpperCase()+label.slice(1),zh,value]);
    if (result.length===100) break;
  }
  return result;
}
export function chineseCopy(raw={}) {
  const copy={};
  for (const [k,limit] of Object.entries({zhName:180,zhDescription:10000,zhFeatures:3000,zhSpecs:6000})) {
    const value=raw?.[k];
    if(value==null||value==="") continue;
    if(typeof value!=="string" || value.length>limit || monetary.test(value.normalize("NFKC"))) throw Error("invalid");
    copy[k]=publicText(value,limit);
  }
  return copy;
}
export function localizedProduct(p,lang) {
  const zh=lang==="zh", c=p.copy||{}, info=p.info||{};
  const title=chineseTerms(p.name).replace(/(\d+)(?:[″"]|′′)\s*/gu,"$1 英寸");
  const name=zh?c.zhName||title:p.name;
  const specs=info.specs?.map(([label,cn,value])=>zh?[cn,chineseTerms(value).replace(/(\d+)(?:[″"]|′′)/gu,"$1 英寸")]:[label,value])||[];
  if (zh && c.zhSpecs) {
    for (const pair of c.zhSpecs.split("\n")) {
      const m=pair.match(/^([^:：]{1,90})[:：]\s*(.+)$/u);
      if(!m) continue;
      const i=specs.findIndex(([label])=>label===m[1].trim());
      specs[i<0?specs.length:i]=[m[1].trim(),m[2]];
    }
  }
  const model=p.model||p.sku;
  const chinese=text=>/\p{Script=Han}/u.test(text||"")?text:"";
  const cnDescription=c.zhDescription||info.zhDescription||chinese(info.description);
  const cnFeatures=c.zhFeatures||info.zhFeatures||chinese(info.summary);
  const known=specs.filter(([label])=>chinese(label));
  // A factual Chinese overview for legacy records. Do not guess at claims in foreign-language prose.
  const description=zh?cnDescription||[name+"，型号为 "+model+"。",p.brand?"品牌为 "+p.brand+"。":""].join(""):info.description||"";
  const features=(zh?cnFeatures||known.slice(0,5).map(([k,v])=>k+"："+v).join("\n"):info.summary||"")
    .split("\n").filter(s=>s&&s!==description);
  const original=zh?[!cnDescription&&info.description,!cnFeatures&&info.summary].filter(Boolean).join("\n"):"";
  return {id:p.id,sku:p.sku,category:p.category,model,name,specs,features,description,original,part:p.part,
    image:p.image||"",price:p.price,available:p.available,revision:p.revision,
    search:[p.name,c.zhName,title,name,p.sku,p.model,p.parentSku,p.brand,p.part].filter(Boolean).join(" "),
    sort:p.name,brand:p.brand||""};
}
export function normalizeSearch(input) {
  return String(input||"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
}
export function matchesProduct(search,query) {
  const normalized=normalizeSearch(search),needle=normalizeSearch(query);
  return !needle||needle.split(" ").every(term=>normalized.includes(term))||
    normalized.replaceAll(" ","").includes(needle.replaceAll(" ",""));
}
const order=new Intl.Collator("en",{numeric:true,sensitivity:"base"});
export function alphabetic(a,b) {
  return order.compare(a.sort||a.name,b.sort||b.name)||order.compare(a.sku,b.sku)||order.compare(a.id,b.id);
}
export const orderable = p=>Number.isSafeInteger(p?.price)&&p.price>0&&Number.isSafeInteger(p.available)&&p.available>0;
