"use client";
import { useState } from "react";
import { matchesProduct } from "@/lib/waqia/catalogue.mjs";

export default function CatalogueSearch({items,lang,initial}) {
  const [value,setValue]=useState(initial);
  const [expanded,setExpanded]=useState(false);
  const [index,setIndex]=useState(-1);
  const zh=lang==="zh";
  const hits=value.trim()&&expanded?items.filter(p=>matchesProduct(p.search,value)):[];
  const shown=hits.slice(0,7);
  const link=p=>"/products/"+p.id+"?"+new URLSearchParams({lang,q:value});
  function keyboard(e){
    if(e.nativeEvent.isComposing)return;
    if(e.key==="Escape"){setExpanded(false);setIndex(-1);return;}
    if(e.key==="Enter"&&shown[index]){
      e.preventDefault();
      window.location.assign(link(shown[index]));
    }
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      setExpanded(true);
      setIndex(i=>e.key==="ArrowDown"?Math.min(shown.length-1,i+1):Math.max(-1,i-1));
    }
  }
  return <form action="/products" role="search" className="sen-search-form sz-search flex gap-2"
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setExpanded(false)}}>
    <input type="hidden" name="lang" value={lang}/>
    <input name="q" role="combobox" autoComplete="off" type="search" maxLength={120}
      aria-expanded={!!shown.length} aria-controls="sz-matches" aria-autocomplete="list"
      aria-activedescendant={shown[index]?"sz-hit-"+index:undefined}
      aria-label={zh?"搜索产品":"Search products"} placeholder={zh?"搜索产品、SKU 或型号":"Search products, SKU or model"}
      value={value} onChange={e=>{setValue(e.target.value);setExpanded(true);setIndex(-1)}}
      onFocus={()=>{setExpanded(true);setIndex(-1)}} onKeyDown={keyboard}
      className="sen-search-input h-9 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-950 outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-100 md:text-xs"/>
    <button className="sen-search-button h-9 shrink-0 rounded-xl bg-cyan-600 px-3 text-xs font-bold text-white hover:bg-cyan-500">{zh?"搜索":"Search"}</button>
    {shown.length>0&&<div className="sz-suggest">
      <div role="listbox" aria-label={zh?"相关产品":"Matching products"} id="sz-matches">
        {shown.map((p,i)=><a key={p.id} id={"sz-hit-"+i} role="option" aria-selected={i===index}
          href={link(p)} onMouseDown={e=>e.preventDefault()} onMouseMove={()=>setIndex(i)}>
          <span><strong>{p.name}</strong><small>{p.sku}</small></span>
        </a>)}
      </div>
      <button type="submit" onMouseDown={e=>e.preventDefault()}>{zh?"查看全部 "+hits.length+" 件产品":"View all "+hits.length+" results"} →</button>
    </div>}
  </form>;
}
