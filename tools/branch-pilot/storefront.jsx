import { WebsiteHero } from "../../components/home/WebsiteHero"
import { readWebsiteContent } from "../../lib/public-website/content.ts"
import { website } from "../../lib/waqia/banners.mjs"
import { categories, listing, money, search } from "./catalog.mjs"
import { Form, Picture } from "./forms"

const chinese={
  title:"全球贸易与",titleAccent:"工业解决方案",description:"立足深圳，连接全球供应商与客户，提供跨行业的采购、销售和技术支持。",
  productsLabel:"探索我们的业务",serviceOne:"全球采购",serviceTwo:"销售与分销",serviceThree:"技术服务与支持",
  serviceFour:"端到端解决方案",benefitOne:"跨国运营",benefitTwo:"多元行业",benefitThree:"销售 · 服务 · 支持",benefitFour:"全球合作伙伴"
}
export function Brand({ctx,doc}){
  const {b,link}=ctx
  return <a className="brand" href={link("home")}>
    {b.id==="sz"?<>
      <Picture src={doc.identity.logo} className="logo"/>
      <Picture src={doc.identity.headerImage} alt={doc.identity.name.en} className="wordmark"/>
    </>:<>
      <Picture src={doc.identity.logo.includes("waqia")?"/brand/sen-official-logo.png":doc.identity.logo} className="logo"/>
      <strong>{b.name}</strong>
    </>}
  </a>
}

export function Home({ctx,preview=false}){
  const {b,lang,t,link}=ctx
  const doc=website(preview?b.site.draft:b.site.published,categories)
  const slides=doc.slides.map((s,i)=>({
    id:s.id, name:i===4?t("香水与香氛","Fragrances & Perfumery"):s.title[lang],
    href:link("products",{category:s.id}),
    image:s.image||(i===4?null:"/website/categories/"+categories[i].slug+".webp"),
    icon:"✿",color:"#c8719e"
  }))
  const design=preview?b.site.design.draft:b.site.design.published
  const home=readWebsiteContent("home",lang==="zh"?chinese:null)
  const custom=design.backdrop!=="/website/skyline.webp"
  const headline=design.headline[lang]
  if(headline!==home.title+(lang==="zh"?"":" ")+home.titleAccent){
    home.title=headline
    home.titleAccent=""
  }
  return <>
    {preview&&<div className="preview"><Brand ctx={ctx} doc={doc}/><b>{t("未发布的预览","Draft preview")}</b><a href={link("website")}>{t("返回编辑","Back to editor")} →</a></div>}
    <div className={"effect-"+design.motion}>
      {design.layout==="globe"?<div className={custom?"custom-hero":""} style={custom?{backgroundImage:"url("+design.backdrop+")"}:undefined}>
        <WebsiteHero content={{...home,productsHref:link("products")}} categories={slides} language={lang}/>
      </div>:<div className={"showcase layout-"+design.layout}>
        <Picture className="backdrop" src={design.backdrop}/>
        <div className="feature">
          <small>{b.countryName} / {b.industry}</small>
          <h1>{headline}</h1><p>{doc.home.intro[lang]}</p>
          {b.active&&!preview&&<a className="primary" href={link("products")}>{t("浏览产品","Explore products")} ↗</a>}
        </div>
      </div>}
    </div>
    <div className="shell intro">
      <div><small>{b.name}</small><h2>{doc.home.title[lang]}</h2><p>{doc.home.intro[lang]}</p></div>
      <div><small>{doc.nav.news[lang]}</small><h2>{doc.news[0].title[lang]}</h2><p>{doc.news[0].body[lang]}</p></div>
    </div>
    <div className="shell contact-strip">
      <b>{doc.identity.name[lang]}</b><span>{doc.contact.address[lang]}</span>
      <span>{doc.contact.email}<br/>{doc.contact.phone}</span>
    </div>
  </>
}

export function Products({ctx}){
  const {b,lang,role,query,t,link}=ctx
  const rows=search(query.q||"",query.category).filter(p=>Object.hasOwn(b.stock,p.id))
  const group=website(b.site.published,categories).slides.find(s=>s.id===query.category)
  return <>
    {group&&<div className="category"><Picture src={group.image||group.fallback} alt={group.title[lang]}/><h2>{group.title[lang]}</h2><a href={link("products")}>{t("所有产品","All products")}</a></div>}
    {!rows.length&&<div className="panel">{t("暂无符合条件的测试产品。","No matching test products.")}</div>}
    <div className="grid cards">
      {rows.map(p=>{
        const offer=listing(b,p.id)
        return <article key={p.id} className="panel product">
          <Picture src={p.image} alt={p.title[lang]}/>
          <small>{p.sku}</small>
          <h2>{p.title[lang]}</h2>
          <details><summary>{t("产品详情","Specifications")}</summary><p>{p.body[lang]}</p></details>
          <div className="line">
            <strong>{offer.price ? money(offer.price,b.currency) : t("仅询价","Quote only")}</strong>
            <span className="pill">{t("可售","Available")} {offer.available}</span>
          </div>
          {role==="buyer"?<Form ctx={ctx} op="" values={{id:p.id,unit:offer.price}} className="actions">
            <input aria-label={t("数量","Quantity")} type="number" min="1" max="9999" step="1" name="quantity" defaultValue="1" required/>
            {offer.price&&offer.available>0?<button name="op" value="add">{t("加入购物车","Add to cart")}</button>:null}
            <button name="op" value="request" className="muted">{t("询价","Request quote")}</button>
          </Form>:<a className="text" href={link("login")}>{t("客户登录后可下单或询价","Customer sign-in to order or request a quote")} →</a>}
        </article>
      })}
    </div>
  </>
}
export function Company({ctx}){
  const {b,lang,t,view}=ctx, d=b.site.published,c=d.contact
  if(b.id!=="sz"&&view==="about")return <section className="panel">{d.home.intro[lang]}</section>
  if(view==="contact")return <section className="panel grid duo"><div>
    <h2>{d.identity.name[lang]}</h2><p>{c.person[lang]}</p>
    <a className="text" href={"tel:"+c.phone.replaceAll(" ","")}>{c.phone}</a><br/>
    <a className="text" href={"mailto:"+c.email}>{c.email}</a>
    <p className="address">{c.address[lang]} {b.id==="sz"&&c.postalCode}</p></div>
    <Picture src={b.id==="sz"?c.image:b.site.design.published.backdrop} alt={b.name} className="scene"/></section>
  if(view==="news"||view==="responsibility"||view==="services")return <div className="grid duo">
    {(b.id==="sz"?d[view]:d.news.slice(0,1)).map(i=><article key={i.id} className="panel"><h2>{i.title[lang]}</h2><p>{i.body[lang]}</p></article>)}</div>
  return <div className="grid duo">
    <section className="panel"><h2>{d.identity.name[lang]}</h2><p>{d.home.intro[lang]}</p>
      <h2>{t("董事会","Board of Directors")}</h2>
      <div className="team">{d.directors.map(i=><figure key={i.id}>
        <Picture src={i.image} alt={i.title[lang]}/><figcaption><b>{i.title[lang]}</b><br/>{i.role[lang]}</figcaption>
      </figure>)}</div>
    </section>
    <section className="panel"><h2>{d.labels.licenseTitle[lang]}</h2><p>{c.license}</p>
      <Picture className="scene" src={d.identity.licenseImage} alt={d.labels.licenseTitle[lang]}/><small>{d.labels.licenseNotice[lang]}</small>
    </section>
  </div>
}
