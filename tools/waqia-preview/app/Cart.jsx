"use client";

import { useSyncExternalStore } from "react";

const changed = "waqia-basket-changed";
function subscribe(notify) {
  window.addEventListener(changed, notify);
  return () => window.removeEventListener(changed, notify);
}
function useBasket(id) {
  const key = "waqia-preview:" + id;
  const value = useSyncExternalStore(subscribe, () => sessionStorage.getItem(key), () => null);
  let counts;
  try { counts = JSON.parse(value) || {}; } catch { counts = {}; }
  function set(product, count) {
    sessionStorage.setItem(key, JSON.stringify({ ...counts, [product.id]: Math.max(0, Math.min(product.available, count)) }));
    window.dispatchEvent(new Event(changed));
  }
  return { counts, set };
}

export function Add({ item, account, lang }) {
  const { counts, set } = useBasket(account);
  const zh = lang === "zh";
  const count = counts[item.id] || 0;
  return <div className="mt-4 flex flex-wrap items-center gap-3">
    <button className="wq-button" disabled={count >= item.available} onClick={() => set(item, count + 1)}>
      {zh ? "加入购物车" : "Add to cart"}</button>
    {count > 0 && <a href={"/cart?lang=" + lang}>{zh ? "查看购物车" : "View cart"} ({count}) →</a>}
  </div>;
}

export function Basket({ items, account, lang }) {
  const { counts, set } = useBasket(account);
  const zh = lang === "zh";
  const chosen = items.filter(item => counts[item.id] > 0 && item.price != null);
  return !chosen.length ? <p>{zh ? "购物车中还没有商品。" : "Your cart is empty."}</p> : <>
    {chosen.map(item => <section key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-5">
      <strong>{item.name}</strong>{item.displayPrice}
      <div className="flex items-center gap-3">
        <button className="wq-button" onClick={() => set(item, counts[item.id]-1)}>−</button>
        {counts[item.id]}<button className="wq-button" disabled={counts[item.id]>=item.available} onClick={() => set(item,counts[item.id]+1)}>+</button>
      </div>
    </section>)}
    <p className="my-5 font-bold">{zh ? "合计" : "Total"} · CNY {(chosen.reduce((n,p) => n + p.price*counts[p.id], 0)/100).toFixed(2)}</p>
    <a className="wq-button" href={"/quote?" + new URLSearchParams({ lang, item: chosen.map(p => p.sku+" × "+counts[p.id]).join(", ") })}>{zh ? "获取报价" : "Request a Quote"}</a>
  </>;
}

export function Quote({ item, lang, account }) {
  const zh = lang === "zh";
  const key = "waqia-local-quote:" + account;
  const draft = useSyncExternalStore(subscribe, () => sessionStorage.getItem(key), () => "");
  return <form onSubmit={event => {
    event.preventDefault();
    sessionStorage.setItem(key, new FormData(event.currentTarget).get("message"));
    window.dispatchEvent(new Event(changed));
  }}>
    <label>{zh ? "产品、数量及具体需求" : "Products, quantities and requirements"}
      <textarea className="my-4 block w-full rounded-xl border border-slate-300 bg-white p-4" required rows={5} name="message" defaultValue={item || ""} />
    </label>
    <button className="wq-button">{zh ? "保存本地草稿" : "Save local draft"}</button>
    {draft && <p role="status" className="mt-5 whitespace-pre-wrap">{zh ? "已保存到本机，未发送。" : "Saved locally. Nothing sent."}<br/>{draft}</p>}
  </form>;
}
