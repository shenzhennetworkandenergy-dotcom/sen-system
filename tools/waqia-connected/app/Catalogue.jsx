import Image from "next/image";
import { notFound } from "next/navigation";
import { matchesProduct,orderable } from "@/lib/waqia/catalogue.mjs";
import { Add } from "../../waqia-preview/app/Cart";

function ProductArt({item,large=false}) {
  if(item.demoPanel) {
    const id="m"+item.id;
    const [a,b,c]=item.demoPanel;
    return <svg className="sz-display" viewBox="0 0 440 282" role="img" aria-label={item.name}>
      <defs>
        <linearGradient id={id+"s"} x1="0" y1="1" x2="1" y2="0">
          <stop stopColor={a}/><stop offset=".62" stopColor={b}/><stop offset="1" stopColor={c}/>
        </linearGradient>
        <linearGradient id={id+"g"} x2="0" y2="1"><stop stopColor="#e8faff"/><stop offset="1" stopColor={b}/></linearGradient>
        <linearGradient id={id+"base"}><stop stopColor="#101622"/><stop offset=".6" stopColor="#535b68"/><stop offset="1" stopColor="#171d25"/></linearGradient>
        <radialGradient id={id+"shadow"}><stop stopColor="#263956" stopOpacity=".25"/><stop offset="1" stopColor="#263956" stopOpacity="0"/></radialGradient>
        <clipPath id={id+"clip"}><rect x="50" y="19" width="340" height="191" rx="2"/></clipPath>
      </defs>
      <ellipse cx="220" cy="261" rx="160" ry="12" fill={"url(#"+id+"shadow)"}/>
      <path d="M205 199h30l-2 54 39 5v4H168v-4l39-5Z" fill={"url(#"+id+"base)"}/>
      <path d="M152 258h136l5 4H147Z" fill="#161d26"/>
      <rect x="45" y="14" width="350" height="206" rx="5" fill="#111822" stroke="#525965"/>
      <g clipPath={"url(#"+id+"clip)"}>
        <path fill={"url(#"+id+"s)"} d="M50 19h340v191H50Z"/>
        <circle cx="297" cy="76" r="83" fill="white" opacity=".09"/>
        <circle cx="297" cy="76" r="59" fill="white" opacity=".12"/>
        <circle cx="297" cy="76" r="39" fill="#fff" opacity=".82"/>
        <path d="M0 122 Q72 48 184 126 T463 64 V242H0Z" fill={"url(#"+id+"g)"} opacity=".86"/>
        <path d="M0 188 Q76 72 217 143 T455 112 V251H0Z" fill={a} opacity=".45"/>
        <path d="M0 130 Q85 246 231 149 T447 118 V250H0Z" fill={"url(#"+id+"s)"}/>
        <path d="M0 128 Q85 245 231 148 T447 117" fill="none" stroke="#fff" strokeWidth="2" opacity=".8"/>
        <path d="M0 177 Q87 244 227 173 T449 149V252H0Z" fill={a} opacity=".63"/>
        <path d="M0 212 Q101 155 222 189 T442 130V252H0Z" fill="#0c1943" opacity=".44"/>
      </g>
      <text x="220" y="217" fontSize="6" fontWeight="bold" textAnchor="middle" fill="#e1e5ee">AOC</text>
    </svg>;
  }
  return item.image?<Image src={item.image} width={large?720:380} height={large?460:225}
    className="sz-picture" unoptimized alt={item.name}/>:<span className="sz-no-photo">
      <svg viewBox="0 0 48 48" width="56" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="m24 4 19 10v20L24 44 5 34V14Z M5 14l19 10 19-10M24 24v20M14 9l20 10v8"/></svg>
      {item.model}</span>;
}

function PriceActions({p,t,href,detail=false,profile,lang}) {
  return <>
    {p.price!=null&&<div className="sz-amount"><strong>{p.displayPrice}</strong>
      <span className={p.available?"sz-yes":"sz-no"}>{p.available?t("深圳现货 · "+p.available,"In Shenzhen · "+p.available):t("暂时缺货","Out of stock")}</span></div>}
    <div className="sz-buttons">
      {!detail&&<a className="sz-more" href={href("/products/"+p.id)}>{t("查看详情","View details")} <span aria-hidden="true">→</span></a>}
      {orderable(p)&&<a className="sz-buy" href={href("/quote",{order:p.id})}>{t("立即订购","Order now")}</a>}
      {detail&&(orderable(p)?<a className="sz-more" href={href("/quote",{item:p.sku})}>{t("获取报价","Request a quote")}</a>
        :<a className="sz-more" href={href("/contact")}>{t("联系我们","Contact us")} →</a>)}
    </div>
    {detail&&profile&&orderable(p)&&<Add item={{id:p.id,available:p.available}} account={profile.id} lang={lang}/>}
  </>;
}

export default function Catalogue({path,items,orbit,query,lang,t,href,profile}) {
  const props={lang,t,href,profile};
  const term=(query.q||"").trim().slice(0,120);
  const category=orbit.find(c=>c.id===query.category);
  const all=items.filter(p=>matchesProduct(p.search,term));
  const matches=category?all.filter(p=>p.category===category.id):all;
  const back={...(term?{q:term}:{}),...(category?{category:category.id}:{})};
  const pageSize=24;
  const totalPages=Math.ceil(matches.length/pageSize);
  const n=Math.max(1,Math.min(totalPages,Number.parseInt(query.page)||1));
  const shown=matches.slice((n-1)*pageSize,n*pageSize);
  const home=<a href={href("/")}>{t("首页","Home")}</a>;
  if(path!=="/products"){
    const p=items.find(p=>path==="/products/"+p.id);
    if(!p)notFound();
    const rows=[[t("产品型号","Model"),p.model],["SKU",p.sku],...(p.part?[[t("制造商料号","Manufacturer part number"),p.part]]:[]),...p.specs];
    return <main className="sz-products"><div>
      <nav>{home}<span>/</span><a href={href("/products",back)}>{t("产品目录","Products")}</a><span>/</span>{p.sku}</nav>
      <section className="sz-feature">
        <div className="sz-visual"><ProductArt item={p} large/></div>
        <div className="sz-info">
          <small>{p.brand||orbit.find(c=>c.id===p.category)?.name} · {p.sku}</small>
          <h1>{p.name}</h1>
          {p.description&&<p className="sz-description">{p.description}</p>}
          {p.features.length>0&&<><h2>{t("产品特点","Key features")}</h2><ul>{p.features.map((v,i)=><li key={i}>{v}</li>)}</ul></>}
          {p.original&&<details className="mt-4"><summary className="text-sm cursor-pointer text-blue-800">查看产品原文</summary>
            <p className="sz-description">{p.original}</p></details>}
          <PriceActions p={p} {...props} detail/>
        </div>
      </section>
      <section className="sz-specs"><h2>{t("技术规格","Technical specifications")}</h2>
        <dl>{rows.map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </section>
    </div></main>;
  }
  return <main className="sz-products"><div>
    <nav>{home}<span>/</span>{t("产品目录","Products")}</nav>
    <div className="sz-heading">
      <h1>{term?t("“"+term+"” 的搜索结果","Results for “"+term+"”"):category?.name||t("全部产品","All products")}</h1>
      <p>{t("共 "+matches.length+" 件产品",matches.length+" products")} <span>·</span> A–Z</p>
    </div>
    <div className="sz-filters">
      <a href={href("/products",{q:term})} aria-current={!category?"page":undefined}>{t("全部","All")}</a>
      {orbit.filter(c=>!term||all.some(p=>p.category===c.id)||category?.id===c.id).map(c=>
        <a key={c.id} href={href("/products",{q:term,category:c.id})} aria-current={category?.id===c.id?"page":undefined}>{c.name}</a>)}
      {term&&<a href={href("/products")} className="sz-clear">{t("清除搜索","Clear search")} ×</a>}
    </div>
    <section className="sz-cards">{shown.map(p=><article key={p.id}>
      <a href={href("/products/"+p.id,back)} className="sz-cardlink">
        <div className="sz-visual"><ProductArt item={p}/></div>
        <small>{p.sku}</small><h2>{p.name}</h2>
      </a>
      <PriceActions p={p} {...props}/>
    </article>)}</section>
    {!shown.length&&<div className="sz-empty"><h2>{t("没有找到匹配的产品","No matching products")}</h2>
      <p>{t("请尝试其他产品名称、型号或 SKU。","Try another product name, model or SKU.")}</p>
      <a className="sz-more" href={href("/products")}>{t("查看全部产品","View all products")} →</a></div>}
    {totalPages>1&&<div className="sz-pager">{n>1&&<a href={href("/products",{...back,page:n-1})}>← {t("上一页","Previous")}</a>}
      {n} / {totalPages}{n<totalPages&&<a href={href("/products",{...back,page:n+1})}>{t("下一页","Next")} →</a>}</div>}
  </div></main>;
}
