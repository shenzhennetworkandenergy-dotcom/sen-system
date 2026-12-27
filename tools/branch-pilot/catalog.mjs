import { initial } from "../../lib/waqia/content.mjs"
import { normalizeInventorySearchQuery } from "../../lib/inventory/product-search.ts"
import { deriveStockStatus } from "../../lib/inventory/stock.ts"

// Pilot identifiers are branch keys, not country codes. Only the two sample
// shops can transact. A market entry is not a legal entity or a live site.
export const countries = [
  ["sz", "CN", "Shenzhen Waqia", "CNY", "Asia/Shanghai"],
  ["dhaka", "BD", "SEN Bangladesh", "BDT", "Asia/Dhaka"],
  ["gr", "GR", "Greece", "EUR"], ["sa", "SA", "Saudi Arabia", "SAR"],
  ["in", "IN", "India", "INR"], ["ae", "AE", "United Arab Emirates", "AED"],
  ["au", "AU", "Australia", "AUD"], ["us", "US", "United States", "USD"],
  ["tt", "TT", "Trinidad & Tobago", "TTD"], ["pt", "PT", "Portugal", "EUR"],
].map(([id, country, name, currency, zone]) => ({id, country, name, currency, zone, active: !!zone}))

const names={CN:"China",BD:"Bangladesh",GR:"Greece",PT:"Portugal",US:"United States",IN:"India",AE:"United Arab Emirates",AU:"Australia",SA:"Saudi Arabia",TT:"Trinidad & Tobago"}
const sectors={NET:"Networking",MED:"Medical equipment",TEX:"Fabrics",APP:"Garments"}
// The first website of each market keeps its original pilot URL key.
// Office and business IDs are independent of the site's route key.
function site(m,id=m.id,name=m.name,sector="NET",channel="01",zone=m.zone){
  const office=m.country+"-"+({CN:"SZ",BD:"DAC",GR:"ATH"}[m.country]||"HQ")
  const business=office+"-"+sector
  return {...m,office,business,sector,industry:sectors[sector],countryName:names[m.country],
    id,name,zone,active:!!zone,code:business+"-"+channel}
}
const market=country=>countries.find(m=>m.country===country)
export const markets=[
  ...countries.map(m=>site(m)),
  site(market("CN"),"sz-trade","Waqia Wholesale","NET","02"),
  site(market("CN"),"sz-med","Shenzhen Medical","MED"),
  site(market("BD"),"dhaka-med","Dhaka Medical","MED"),
  site(market("BD"),"dhaka-wear","Dhaka Garments","APP"),
  site(market("GR"),"gr-fabric","Athens Fabrics","TEX","01","Europe/Athens")
]
export const sitesInCountry=country=>markets.filter(m=>m.country===country)
export const photo=m=>({MED:"medical-equipment",NET:"networking",TEX:"garments",APP:"garments"})[m.sector]

// Read-only snapshot of public SEN business IDs, in the order observed on
// /api/waqia. No automatic contact with the website during development.
export const categories = [
  ["50bb9664-11e2-4760-bc3a-0b0579ab5b1a", "Networking"],
  ["afbf1bb5-6df2-41a2-9c2e-4d4657303bea", "Medical Equipment"],
  ["e83f94eb-2e16-401e-8f1b-12d0fc572ef2", "Energy"],
  ["f8e64812-dc5d-452f-8106-d9869e6c6a14", "Commercial Equipment"],
  ["6a30bc9a-1e08-45ba-b53c-1fb889794a1d", "Fragrances & Perfumery"],
  ["b0b7568f-a42e-405b-b162-0e79034e2a22", "Garments"],
  ["4554f80d-90c5-4933-920e-abb3f6eca5b9", "Industrial Automation"],
  ["789bb0b0-e1b0-4925-9e9b-13936b39210e", "Industrial Components"],
  ["46c93fce-be22-4c47-a7af-22f6f13719b9", "Semiconductors"]
].map(([id,name]) => ({ id,name,slug:name.toLowerCase().replaceAll(" ","-") }))

// Use the existing publication's product keys. All SKUs, quantities and
// money values below are examples. Amounts are integer minor units.
const networking = initial.products.map(({id, title, body, image}, index) => ({
  id, title, body, image, sku:"NET-"+String(index+1).padStart(3,"0"), category: categories[0].id
}))
function sample(id,sku,en,zh,description,descriptionZh,category){
  return {id,sku,title:{en,zh},body:{en:description,zh:descriptionZh},
    image:categories[category].slug==="medical-equipment"?"/waqia/assets/medical-equipment.webp":"/website/categories/garments.webp",category:categories[category].id}
}
export const products=[...networking,
  sample("m1","MED-001","Imaging system","医学影像系统","Demo equipment enquiry","设备询价示例",1),
  sample("m2","MED-002","Patient monitor","病人监护仪","Sample equipment listing","设备目录示例",1),
  sample("f1","TEX-001","Cotton poplin","纯棉府绸","Per metre · 145 cm wide","每米 · 幅宽145厘米",5),
  sample("f2","TEX-002","Linen blend","混纺亚麻","Per metre · 150 cm wide","每米 · 幅宽150厘米",5),
  sample("g1","APP-001","Cotton shirt","棉衬衫","Sample apparel listing","服装目录示例",5)]
export const offered=(b)=>products.filter(p=>Object.hasOwn(b.stock,p.id))
export function makeStock(branch) {
  const ranges={MED:["m1","m2"],TEX:["f1","f2"],APP:["g1"]}
  const chosen=ranges[branch.sector]||networking.map(p=>p.id)
  const prices = {sz:[28000,13400,61000,44500,22500,null,3500,16500],
    dhaka:[580000,265000,1210000,898000,450000,7900000,78000,339000],
    gr:[3900], pt:[4200],"sz-med":[null,92000],"sz-trade":[23500,12400],
    "dhaka-med":[null,1850000],"gr-fabric":[1250,1890],"dhaka-wear":[125000]}
  return Object.fromEntries(chosen.map((id,i)=>[id,{
    price:prices[branch.id]?.[i]??null, expiry:null,
    physical:branch.active ? (branch.country==="CN"?12:50)+i : 0, held:0
  }]))
}
export const today = (branch, time = new Date()) => new Intl.DateTimeFormat("sv-SE",{
  timeZone: branch.zone || "UTC", year:"numeric",month:"2-digit",day:"2-digit"
}).format(time)
export function listing(branch, id) {
  const stock=branch.stock[id]
  const available=stock.physical-stock.held
  const expired=stock.expiry && stock.expiry<today(branch)
  return {price:expired?null:stock.price,available,status:deriveStockStatus(available,3)}
}
export function search(query,category) {
  const q=normalizeInventorySearchQuery(query).toLowerCase()
  return products.filter(p=>(!category || category===p.category) &&
    [p.sku,p.title.en,p.title.zh].some(s=>s.toLowerCase().includes(q)))
}
export function money(n,currency) {
  return currency+" "+(n/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})
}
