import {fresh} from "../../lib/waqia/model.mjs"
import {photo} from "./catalog.mjs"

const seeds={
  MED:["#006761","split","soft","Equipment for your care team","医疗设备采购","Request a quote for medical equipment and accessories.","联系我们获取医疗设备与配件报价。","Equipment enquiries","设备咨询"],
  APP:["#663f6e","cover","soft","Apparel from Dhaka","达卡服装","Find cotton apparel for wholesale orders.","精选批发棉质服装。","Available styles","现有款式"],
  TEX:["#84442f","cover","off","Fabrics by the metre","精选面料","Explore cotton and linen blends for your next collection.","探索适合新系列的棉麻混纺面料。","Cotton and linen","棉麻面料"],
  NET:["#0d57ae","globe","soft","Global Trade & Industrial Solutions","全球贸易与工业解决方案","Explore network equipment and accessories.","路由器、交换机和网络配件。","Networking catalogue","网络设备目录"]
}
export function makeSite(m){
  const state=fresh()
  const [color,layout,motion,en,zh,intro,cn,news,newsZh]=seeds[m.sector]
  const appearance={color,layout:m.id==="sz-trade"?"split":layout,motion,
    headline:{en,zh},backdrop:layout==="globe"&&m.id!=="sz-trade"?"/website/skyline.webp":"/waqia/assets/"+photo(m)+".webp"}
  if(m.id!=="sz"){
    const d=structuredClone(state.draft)
    d.identity.name.en=m.name
    d.identity.name.zh=m.name
    d.home.intro.en=m.active?intro:m.name+" · Local site preview"
    d.home.intro.zh=cn
    d.news[0].title.en=m.active?news:m.name+" · News"
    d.news[0].title.zh=newsZh
    d.news[0].body.en="Select a product to check its availability or request a quote."
    d.news[0].body.zh="选择产品查看库存或索取报价。"
    d.contact.person.en=m.name+" · Sales"
    d.contact.person.zh=m.name+" · 销售"
    d.contact.email=m.id+"@example.test"
    d.contact.phone="+00 000 000 000"
    d.contact.address.en=m.countryName+" · Demo address"
    d.contact.address.zh="中国 · 示例地址"
    state.draft=state.published=d
  }
  return {...state,design:{draft:appearance,published:appearance,previous:null}}
}
export const styleChanged=site=>JSON.stringify(site.design.draft)!==JSON.stringify(site.design.published)
