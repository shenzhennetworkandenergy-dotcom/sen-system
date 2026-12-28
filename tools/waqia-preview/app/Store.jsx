import Image from "next/image";
import { redirect, notFound } from "next/navigation";
import { WebsiteHero } from "@/components/home/WebsiteHero";
import { dashboardPathForRole } from "@/lib/constants/routes";
import { waqia as fallback, homepage, catalogue } from "./catalog";
import Catalogue from "../../waqia-connected/app/Catalogue";
import Header from "./Header";
import { Add, Basket, Quote } from "./Cart";

function Inner({ path, query, profile, lang, t, href, orbit, items, connected }) {
  const waqia=connected?.content ?? fallback;
  const page = (label, children) => <main className="wq-section">
    <div className="mx-auto max-w-6xl">
      <a href={href("/")}>{t("首页","Home")}</a> / Shenzhen Waqia
      <h1 className="mb-8 mt-3 text-4xl font-bold text-blue-950">{label}</h1>
      {children}
    </div>
  </main>;
  const grid = children => <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
  const articles = records => grid(records.map(r =>
    <article key={r.id}>
      {r.image && <Image src={r.image} alt="" width={500} height={265} className="aspect-[2/1] w-full rounded-xl object-cover" />}
      <h2>{r.title[lang]}</h2><p>{r.body[lang]}</p>
    </article>));
  const quote = (item = "") => <a className="mt-4 inline-block font-semibold" href={href("/quote", { item })}>
    {t("获取报价","Request a Quote")} →</a>;
  const contact = waqia.contact;
  if (path === "/about") return page(waqia.nav.about[lang], <>
    {articles(waqia.about)}
    <h2>{waqia.labels.board[lang]}</h2>
    <div className="grid gap-5 sm:grid-cols-2">{waqia.directors.map(d => <article key={d.id} className="flex items-center gap-6">
      <Image src={d.image} alt={d.title[lang]} width={112} height={128} className="h-32 rounded-xl bg-sky-50 object-cover object-top" />
      <div><strong>{d.title[lang]}</strong><p>{d.role[lang]}</p></div>
    </article>)}</div>
    <h2>{waqia.labels.licenseLabel[lang]} · {contact.license}</h2>
    <Image src={waqia.identity.licenseImage} alt={t("营业执照","Business license")} width={650} height={420} draggable={false} className="mx-auto max-w-full" />
  </>);
  if (path === "/businesses") return page(t("业务领域","Businesses"), grid(orbit.map(c =>
    <a key={c.id} href={c.href} className="block overflow-hidden rounded-2xl bg-white shadow-sm">
      <Image src={c.banner} alt="" width={400} height={180} className="h-44 w-full object-cover object-right" />
      <strong className="block px-5 py-4">{c.name} →</strong>
    </a>)));
  if (connected?.catalogue && (path==="/products"||path.startsWith("/products/")))
    return <Catalogue {...{path,items,orbit,query,lang,t,href,profile}}/>;
  if (path === "/products") {
    const category = orbit.find(c => c.id === query.category);
    const results = connected ? items.filter(p => (!query.category || p.category===query.category) &&
      p.search.includes((query.q||"").trim().toLowerCase())) : catalogue(lang, query.q, query.category);
    return page(category?.name || t("产品","Products"), <>
      <div className="mb-6 flex flex-wrap gap-4">
        <a href={href("/products")}>{t("所有产品","All products")}</a>
        {orbit.map(c => <a aria-current={category?.id === c.id ? "page" : undefined} key={c.id} href={c.href}>{c.name}</a>)}
      </div>
      {results.length ? grid(results.map(p => <article key={p.id}>
        <a href={href("/products/" + p.id)}>
          <Image src={p.image} width={400} height={210} alt="" className="h-48 w-full object-contain" />
          <h2>{p.name}</h2></a>
        <p>{p.sku} · <b>{p.displayPrice}</b></p>{quote(p.sku)}
      </article>)) : <><p>{t("深圳分公司暂无匹配的在售产品，请联系我们询价。","No matching products in the Shenzhen catalogue. Contact us for a quote.")}</p>
        {quote(query.q || category?.name)}</>}
    </>);
  }
  const product = items.find(p => "/products/" + p.id === path);
  if (product) return page(product.name, <article className="grid items-center gap-8 sm:grid-cols-2">
    <Image src={product.image} alt={product.name} width={460} height={320} className="h-72 w-full object-contain" />
    <div><p>{product.sku}</p><h2>{product.displayPrice}</h2><p>{product.description}</p>
      {connected && product.price!=null && <p className="my-3 text-sm">{t("深圳可用数量","Shenzhen availability")} · {product.available}</p>}
      {product.price != null && product.available>0 && (profile ? <Add item={product} account={profile.id} lang={lang} />
        : <a className="wq-button mr-5 mt-5" href={href("/login")}>{t("登录","Login")}</a>)}{quote(product.sku)}</div>
  </article>);
  if (path === "/quote") return page(t("获取报价","Request a Quote"), <Quote account={profile?.id || "guest"} lang={lang} item={query.item} />);
  if (path === "/global-network") return page(t("全球网络","Global Network"), grid([
    <article key="cn"><h2>{waqia.identity.name[lang]}</h2><p>{contact.address[lang]}</p><a href={href("/contact")}>{t("联系我们","Contact")}</a></article>,
    <article key="bd"><h2>{t("SEN 孟加拉国总部","SEN Bangladesh Headquarters")}</h2><a href="https://www.sen.com.bd/" target="_blank" rel="noreferrer">sen.com.bd ↗</a></article>,
  ]));
  if (path === "/contact") return page(t("联系我们","Contact"), <article className="grid items-center gap-6 md:grid-cols-2">
    <div><h2>{waqia.identity.name[lang]}</h2><p>{contact.person[lang]}</p>
      <a href={"tel:" + contact.phone.replaceAll(" ","")}>{contact.phone}</a><br/>
      <a href={"mailto:" + contact.email}>{contact.email}</a>
      <p className="mt-3 whitespace-pre-line">{contact.address[lang]} · {contact.postalCode}</p>{quote()}</div>
    <Image src={waqia.home.profileImage} alt="Shenzhen" width={550} height={300} className="rounded-lg" />
  </article>);
  if (path === "/forgot-password") return page(t("忘记密码","Forgot password"), <article>
    <p>{t("测试账号的密码为 WaqiaDemo!，实际密码不会被修改。","Use WaqiaDemo! for the sample staff account. No real password will be changed.")}</p>
    <a href={href("/login")}>{t("返回登录","Back to sign in")}</a>
  </article>);
  const group = { "/news": "news", "/responsibility": "responsibility", "/solutions": "services" }[path];
  if (group) return page(waqia.nav[group][lang], <>{articles(waqia[group])}{quote()}</>);
  if (["/profile","/cart","/admin","/employee","/account"].includes(path)) {
    if (!profile) redirect(href("/login", path === "/cart" ? { next: path } : {}));
    if (path === "/cart") return page(t("购物车","Cart"), <Basket items={items} lang={lang} account={profile.id} />);
    const dashboard = dashboardPathForRole(profile.role);
    if (path !== "/profile" && path !== dashboard) redirect(href(dashboard));
    const role = { admin: t("管理后台","Admin Dashboard"), employee: t("员工工作台","Employee Dashboard"), customer: t("我的账户","My Dashboard") }[profile.role];
    const roleName = { admin: t("管理员","Admin"), employee: t("员工","Employee"), customer: t("客户","Customer") }[profile.role];
    return page(path === "/profile" ? t("个人资料","My Profile") : role, <article>
      <p>Shenzhen Waqia · CN · CNY</p><h2>{profile.email}</h2>
      <p>{t("当前身份","Signed in as")} · {roleName}</p>
      <div className="mt-6 flex flex-wrap items-center gap-5"><a className="wq-button" href={href("/products")}>{t("查看产品","View products")}</a>
        <a href={href("/quote")}>{t("获取报价","Request a Quote")}</a>
        <a href={href("/logout")}>{t("退出","Logout")}</a></div>
    </article>);
  }
  notFound();
}

export default function Store({ path, lang, query, profile, connected }) {
  const t = (zh, en) => lang === "zh" ? zh : en;
  const href = (url, params = {}, language = lang) => url + "?" + new URLSearchParams({ ...params, lang: language });
  const waqia=connected?.content ?? fallback;
  const { content, orbit } = homepage(lang, href, connected?.categories, connected?.content);
  const props = { path, lang, t, href, query, profile, items: connected ? connected.items : catalogue(lang), orbit, connected };
  return <div className="public-experience">
    <Header {...props} />
    {connected?.offline && <p className="bg-amber-50 p-3 text-center text-amber-900" role="status">{t("产品目录暂不可用，请稍后重试。","Catalogue unavailable. Try again shortly.")}</p>}
    {path === "/" ? <main><WebsiteHero language={t("zh-CN","en")} content={content} categories={orbit} /></main>
      : connected?.body ?? <Inner {...props} />}
    <footer className="website-payment-strip px-5 py-7 text-sm text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-5">
        <strong>{waqia.identity.name[lang]}</strong>
        {["about","news","responsibility","contact"].map(k => <a className="!text-white" key={k} href={href("/"+k)}>{waqia.nav[k][lang]}</a>)}
        <small>{connected?.live ? waqia.identity.footer?.[lang] || waqia.identity.name[lang] : t("本地预览 · 测试数据 · 不收款","Local preview · Test data · No payments")}</small>
      </div>
    </footer>
    <a className="wq-chat" href={href("/contact")} aria-label={t("联系我们","Contact us")}>
      <svg width="23" height="23" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.6 3 2 6.6 2 11s4.6 8 10 8c1.1 0 2.1-.1 3-.4L20 21l-1-4.3c2-1.4 3-3.4 3-5.7 0-4.4-4.6-8-10-8Z"/></svg>
    </a>
  </div>;
}
