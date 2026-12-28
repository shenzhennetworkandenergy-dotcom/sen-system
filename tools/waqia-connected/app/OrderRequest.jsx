"use client";

import {useState} from "react";

export default function OrderRequest({product:p,lang,request,changed}) {
  const [qty,setQty]=useState("1");
  const [busy,setBusy]=useState(false);
  const t=(zh,en)=>lang==="zh"?zh:en;
  const valid=p && /^[1-9]\d{0,5}$/.test(qty) && Number(qty)<=p.available;
  const total=valid?p.price*Number(qty):0;
  return <main className="sz-wrap"><div>
    <a href={"/products?lang="+lang}>← {t("返回产品目录","Back to products")}</a>
    <h1>{t("确认订购申请","Review order request")}</h1>
    {changed&&<p className="sz-note" role="alert">{t("价格或数量已更新，请重新确认。","Price or availability changed. Please check again.")}</p>}
    {!p?<p className="sz-note">{t("该产品暂不可订购。","This product is currently unavailable to order.")}</p>:
    <article><form action={"/submit?lang="+lang} method="post" onSubmit={()=>setBusy(true)}>
      <input type="hidden" name="request" value={request}/>
      <input type="hidden" name="intent" value="order"/>
      <input type="hidden" name="item" value={p.id+":"+p.revision}/>
      <small>{p.sku}</small><h2>{p.name}</h2>
      <div className="sz-line"><span>{t("单价","Unit price")} · {p.displayPrice}</span>
      <label>{t("数量","Quantity")}<input className="sz-entry" type="number" min="1" max={p.available} name="quantity"
        required value={qty} onChange={e=>setQty(e.target.value)}/></label></div>
      <div className="sz-line">
        <strong aria-live="polite">{valid?t("合计","Total")+" · CNY "+Math.floor(total/100).toLocaleString("en-US")+"."+String(total%100).padStart(2,"0"):
          t("请检查数量","Check quantity")}</strong>
        <button disabled={busy||!valid} className="sz-action disabled:opacity-50">{t("提交订购申请","Submit order request")} →</button>
      </div>
      <p className="mt-5">{t("深圳团队将确认库存和交付安排。提交申请无需付款，也不会锁定库存。","The Shenzhen team will confirm stock and delivery. Submitting a request takes no payment and reserves no stock.")}</p>
    </form></article>}
  </div></main>;
}
