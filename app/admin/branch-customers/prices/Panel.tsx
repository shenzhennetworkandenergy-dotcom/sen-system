import { getCurrentProfile } from "@/lib/auth/session";
import { showShenzhen } from "@/lib/customers/shenzhen-server";
import { adminPrices, connected, productionPortal, workspace } from "@/lib/waqia/connected.mjs";
import { activeProducts } from "@/lib/waqia/central";

export const pricePath="/admin/branch-customers/prices";
export async function Panel({product,feedback}:{product?:string;feedback?:string}) {
  if(!connected(process.env)) return null;
  const session=await getCurrentProfile();
  if(!await showShenzhen(session)) return null;
  const products=await (async()=>{
    const {items}=await activeProducts();
    const prices=adminPrices(workspace(),session);
    return items.filter(item=>!product||item.product===product).map(item=>({...item,row:prices.get(item.product+":"+item.variant)}));
  })().catch(()=>null);
  if(!products) return <p role="status">Shenzhen prices are unavailable. SEN product entry remains available.</p>;
    const control="mt-1 block w-full rounded-lg border border-blue-200 bg-white p-2 font-medium text-slate-950";
    return <section id="waqia" className="mb-6 rounded-2xl border border-sky-200 bg-sky-50 p-5 text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-blue-950">Shenzhen Waqia · RMB pricing</h2>
        <a href={product?pricePath:"/admin/branch-customers"+(productionPortal(process.env)?"?portal=1":"")} className="font-semibold text-blue-800 underline">
          {product?"All Shenzhen prices":"Shenzhen Customers"}</a>
      </div>
      <p className="my-2 text-sm">Save Shenzhen prices separately. Bangladesh prices and stock stay unchanged. Leave the price empty for enquiries only.</p>
      {feedback && <p role="status" className="my-3 rounded-xl bg-white p-3 font-semibold">
        {feedback==="saved"?"Shenzhen listing saved.":feedback==="stale"?"Listing changed. Review the new price before saving.":"Check the CNY price, expiry and quantity."}</p>}
      {!products.length && <p>Save and activate a public product and its SKU before setting a Shenzhen price.</p>}
      {products.map(item=>{
        const row=item.row;
        return <form key={item.id} method="post" action={pricePath+"/update"}
          className="my-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <input type="hidden" name="product" value={item.product}/><input type="hidden" name="variant" value={item.variant}/>
          <input type="hidden" name="revision" value={row?.revision??0}/><input type="hidden" name="return" value={product?"product":"list"}/>
          <div className="mb-3 flex flex-wrap justify-between gap-3">
            <strong>{item.sku} · {item.name}</strong>
            <a className="text-sm font-semibold text-blue-700 underline" href={"/admin/products/"+item.product}>SEN product entry</a>
          </div>
          <div className="grid items-end gap-3 text-sm font-semibold sm:grid-cols-2 xl:grid-cols-5">
            <label>Unit price (CNY)<input name="unit" inputMode="decimal" placeholder="Enquiry only"
              defaultValue={row?.unit?(Number(row.unit)/100).toFixed(2):""} className={control}/></label>
            <label>Shenzhen quantity<input name="available" type="number" min={0} max={100000} required
              defaultValue={Number(row?.available??0)} className={control}/></label>
            <label>Valid through · Shanghai<input name="expires" type="date" defaultValue={String(row?.expires??"")} className={control}/></label>
            <label>Storefront<select name="published" defaultValue={String(row?.published??0)} className={control}>
              <option value="0">Hidden</option><option value="1">Published</option></select></label>
            <button className="rounded-lg bg-blue-800 p-2.5 text-white hover:bg-blue-900">Save RMB price</button>
          </div>
        </form>;
      })}
    </section>;
}
