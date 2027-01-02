import { alphabetic, matchesProduct } from "@/lib/waqia/catalogue.mjs";
import { catalogueEnabled } from "@/lib/waqia/runtime.mjs";
import { getCurrentProfile } from "@/lib/auth/session";
import { showShenzhen } from "@/lib/customers/shenzhen-server";
import { adminPrices, connected, productionPortal, workspace } from "@/lib/waqia/connected.mjs";
import { activeProducts } from "@/lib/waqia/central";

export const pricePath="/admin/branch-customers/prices";
export async function Panel({product,feedback,query='',page=1}:{product?:string;feedback?:string;query?:string;page?:number}) {
  if(!connected(process.env)) return null;
  const session=await getCurrentProfile();
  if(!await showShenzhen(session)) return null;
  const catalogue=catalogueEnabled(process.env);
  const products=await (async()=>{
    const {items}=await activeProducts();
    const prices=adminPrices(workspace(),session);
    return items.filter(item=>(!product||item.product===product)&&!("displayOnly" in item&&item.displayOnly)).map(item=>({...item,row:prices.get(item.product+":"+item.variant)}));
  })().catch(()=>null);
  if(!products) return <p role="status">Shenzhen prices are unavailable. SEN product entry remains available.</p>;
  const browse=catalogue&&!product;
  const hits=browse?products.filter(item=>matchesProduct(
    [item.sku,item.name,item.model,item.row?.copy?.zhName,"brand" in item?item.brand:"","part" in item?item.part:""].join(" "),query)).sort(alphabetic):products;
  const size=24;
  const last=Math.max(1,Math.ceil(hits.length/size));
  const at=Number.isSafeInteger(page)?Math.max(1,Math.min(last,page)):1;
  const listing=browse?hits.slice((at-1)*size,at*size):hits;
  const link=(n:number)=>pricePath+"?"+new URLSearchParams({q:query,page:String(n)});
  const control="mt-1 block w-full rounded-lg border border-blue-200 bg-white p-2 font-medium text-slate-950";
    return <section id="waqia" className="mb-6 rounded-2xl border border-sky-200 bg-sky-50 p-5 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-blue-950">Shenzhen Waqia · RMB pricing</h2>
        <a href={product?pricePath:"/admin/branch-customers"+(productionPortal(process.env)?"?portal=1":"")} className="font-semibold text-blue-800 underline">
          {product?"All Shenzhen prices":"Shenzhen Customers"}</a>
      </div>
      <p className="my-2 text-sm">Save Shenzhen prices separately. Bangladesh prices and stock stay unchanged. {catalogue?"Every active public product is listed. An empty or hidden price leaves the product visible without an amount. Orders require a current price and Shenzhen stock.":"Leave the price empty for enquiries only."}</p>
      {feedback && <p role="status" className="my-3 rounded-xl bg-white p-3 font-semibold">
        {feedback==="saved"?"Shenzhen listing saved.":feedback==="stock"?"Quantity cannot be lower than the reserved stock.":feedback==="stale"?"Listing changed. Review the new price before saving.":"Check price, expiry, quantity and translated text. Use one label and value per line for specifications."}</p>}
      {!products.length && <p>Save and activate a public product and its SKU before setting a Shenzhen price.</p>}
      {browse&&<div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <form method="get" action={pricePath} className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="Search Shenzhen products" placeholder="Name, SKU, model or brand" name="q" maxLength={120} defaultValue={query}
            className="w-64 max-w-full rounded-lg border border-blue-200 bg-white p-2 text-slate-950"/>
          <button className="rounded-lg bg-blue-800 px-4 py-2 font-semibold text-white">Search</button>
          {query&&<a className="text-blue-800 underline" href={pricePath}>Clear</a>}
        </form>
        <nav className="flex items-center gap-4">
          {at>1&&<a className="underline" href={link(at-1)}>← Previous</a>}
          <span>{hits.length} products · A–Z {last>1?" · "+at+" / "+last:""}</span>
          {at<last&&<a className="underline" href={link(at+1)}>Next →</a>}
        </nav>
      </div>}
      {listing.map(item=>{
        const row=item.row;
        return <form key={item.id} method="post" action={pricePath+"/update"}
          className="my-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <input type="hidden" name="product" value={item.product}/><input type="hidden" name="variant" value={item.variant}/>
          <input type="hidden" name="revision" value={row?.revision??0}/><input type="hidden" name="return" value={product?"product":browse&& (query||at>1)?"list:"+at+":"+query:"list"}/>
          <div className="mb-3 flex flex-wrap justify-between gap-3">
            <strong>{item.sku} · {item.name}</strong>
            <a className="text-sm font-semibold text-blue-700 underline" href={"/admin/products/"+item.product}>SEN product entry</a>
          </div>
          <div className="grid items-end gap-3 text-sm font-semibold sm:grid-cols-2 xl:grid-cols-5">
            <label>Unit price (CNY)<input name="unit" inputMode="decimal" placeholder={catalogue?"No price shown":"Enquiry only"}
              defaultValue={row?.unit?(Number(row.unit)/100).toFixed(2):""} className={control}/></label>
            <label>Shenzhen quantity {row?.reserved>0&&<small> · {row.reserved} reserved · {row.available-row.reserved} free</small>}<input name="available" type="number" min={Number(row?.reserved??0)} max={100000} required
              defaultValue={Number(row?.available??0)} className={control}/></label>
            <label>Valid through · Shanghai<input name="expires" type="date" defaultValue={String(row?.expires??"")} className={control}/></label>
            <label>{catalogue?"RMB price visibility":"Storefront"}<select name="published" defaultValue={String(row?.published??(catalogue?1:0))} className={control}>
              <option value="0">Hidden</option><option value="1">Published</option></select></label>
            <button className="rounded-lg bg-blue-800 p-2.5 text-white hover:bg-blue-900">Save RMB price</button>
          </div>
          {catalogue && <details className="mt-4 border-t border-slate-200 pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-blue-800">中文 · Chinese product details</summary>
            <p className="my-2 text-sm">Optional Shenzhen copy for this SKU. Leave fields blank to use catalogue data. Keep prices in the CNY field above.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>产品名称 · Name<input maxLength={180} name="zhName" className={control} defaultValue={row?.copy?.zhName||""}/></label>
              <label>产品特点 · Features<textarea rows={3} name="zhFeatures" className={control} maxLength={3000} defaultValue={row?.copy?.zhFeatures||""}/></label>
              <label>产品介绍 · Description<textarea rows={5} name="zhDescription" className={control} maxLength={10000} defaultValue={row?.copy?.zhDescription||""}/></label>
              <label>规格参数 · Specifications<textarea rows={5} name="zhSpecs" className={control} maxLength={6000} placeholder="分辨率：2560 × 1440" defaultValue={row?.copy?.zhSpecs||""}/></label>
            </div>
          </details>}
        </form>;
      })}
    </section>;
}
