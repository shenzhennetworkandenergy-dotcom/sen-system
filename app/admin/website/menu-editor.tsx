"use client";

import { useState } from "react";
import type { MenuItem } from "@/lib/public-website/presentation";

export function MenuEditor({ menu }: { menu: MenuItem[] }) {
  const [items, setItems] = useState(menu);
  const field = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm";
  const button = "rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-semibold disabled:opacity-35";
  function update(index: number, partial: Partial<MenuItem>) {
    setItems(items.map((item, i) => index === i ? { ...item, ...partial } : item));
  }
  function move(index: number, direction: number) {
    const copy = [...items];
    [copy[index], copy[index + direction]] = [copy[index + direction], copy[index]];
    setItems(copy);
  }
  return (
    <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm sm:p-5">
      <h2 className="text-base font-bold">Navigation tabs</h2>
      <p className="text-sm text-slate-600">Use public paths like /about or /#categories. Products, Download and account controls are always available.</p>
      <input type="hidden" name="menu" value={JSON.stringify(items)} />
      {items.map((item, index) => (
        <fieldset key={index} className="rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold">Tab {index + 1}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs font-semibold">English label<input required maxLength={60} className={field} value={item.en} onChange={(event) => update(index, { en: event.target.value })} /></label>
            <label className="text-xs font-semibold">বাংলা নাম<input lang="bn" maxLength={60} className={field} value={item.bn} onChange={(event) => update(index, { bn: event.target.value })} /></label>
            <label className="text-xs font-semibold">Destination<input required maxLength={300} className={field} value={item.href} onChange={(event) => update(index, { href: event.target.value })} /></label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="mr-2 flex items-center gap-1.5 text-sm"><input type="checkbox" checked={!item.hidden} onChange={(event) => update(index, { hidden: !event.target.checked })} />Visible</label>
            <button className={button} type="button" disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
            <button className={button} type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)}>Move down</button>
            <button className={button} type="button" onClick={() => setItems(items.filter((_, i) => index !== i))}>Remove</button>
          </div>
        </fieldset>
      ))}
      <button type="button" className={button} disabled={items.length >= 30}
        onClick={() => setItems([...items, { en: "", bn: "", href: "/", hidden: false }])}>Add menu tab</button>
    </section>
  );
}
