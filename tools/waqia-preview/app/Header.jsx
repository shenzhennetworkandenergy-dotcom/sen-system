import CatalogueSearch from "../../waqia-connected/app/CatalogueSearch";
import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { dashboardPathForRole } from "@/lib/constants/routes";
import { waqia as fallback } from "./catalog";

export default function Header({ lang, t, href, path, query, profile, items, connected }) {
  const waqia=connected?.content ?? fallback;
  const pages = [["/", "首页", "Home"], ["/products","产品","Products"], ["/about","关于我们","About Us"],
    ["/businesses","业务领域","Businesses"], ["/solutions","解决方案","Solutions"],
    ["/global-network","全球网络","Global Network"], ["/contact","联系我们","Contact"]];
  const labels = { admin: t("管理后台","Admin Dashboard"), customer: t("我的账户","My Dashboard"), employee: t("员工工作台","Employee Dashboard") };
  const links = pages.map(([url, zh, en]) => <li key={url}><a href={href(url)} className="sen-menu-box"
    aria-current={path === url ? "page" : undefined}>{t(zh, en)}</a></li>);
  const app = <li><a href="https://www.sen.com.bd/app" rel="noreferrer" target="_blank" className="sen-menu-box website-download">
    {t("下载 SEN 应用", "Download SEN App")} <span aria-hidden="true">↓</span></a></li>;
  const actions = profile ? <>
    <a href={href("/cart")} className="sen-menu-box sen-cart-link">{t("购物车", "Cart")}</a>
    <a href={href(dashboardPathForRole(profile.role))} className="sen-menu-box">{labels[profile.role]}</a>
    <a href={href("/profile")} className="sen-menu-box sen-profile-box">
      <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-white">{profile.email[0].toUpperCase()}</span>
      {t("个人资料", "My Profile")}</a>
    {connected ? <form method="post" action={href("/auth")}><button name="op" value="logout" className="sen-menu-box">{t("退出","Logout")}</button></form>
      : <a href={href("/logout")} className="sen-menu-box">{t("退出", "Logout")}</a>}
  </> : <>
    <a href={href("/login")} className="sen-menu-box">{t("登录", "Login")}</a>
    <a href={href("/quote")} className="sen-menu-box sen-button-glow">{t("获取报价", "Request a Quote")}</a>
  </>;
  const title = waqia.identity.name[lang];
  return <header className="sen-header website-header sticky top-0 z-[80]">
    <div className="sen-header-shell website-header-shell">
      <Container className="sen-header-main website-header-main flex min-h-20 items-center justify-between gap-2 py-2">
        <a href={href("/")} className="sen-brand-link min-w-0 shrink-0" aria-label={title}>
          <span className="sen-brand-mark"><Image alt="" src={waqia.identity.logo} width={80} height={80} priority /></span>
          <Image className="waqia-wordmark" alt={title} src={waqia.identity.headerImage} width={235} height={40} priority />
        </a>
        <nav className="website-desktop-nav hidden lg:block" aria-label={t("主导航","Navigation")}>
          <ul className="sen-header-nav flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">{links}{app}</ul>
        </nav>
        <div className="sen-header-actions hidden items-center gap-2 lg:flex">{actions}</div>
        <div className="website-header-tools flex shrink-0 items-center gap-2">
          {!profile && <a className="mobile-login lg:hidden" href={href("/login")}>{t("登录","Login")}</a>}
          <nav className="waqia-lang" aria-label={t("语言","Language")}>
            {["zh","en"].map(code => <a lang={code} key={code} href={href(path, query, code)} aria-current={code === lang ? "true" : undefined}>{code === "zh" ? "中文" : "English"}</a>)}
          </nav>
          <details className="waqia-menu lg:hidden"><summary aria-label={t("菜单","Menu")}>☰</summary>
            <nav><ul>{links}{app}</ul>{actions}</nav></details>
        </div>
      </Container>
      <Container className="pb-2">
        <div className="sen-header-search mx-auto w-full max-w-xl">
          {connected?.catalogue?<CatalogueSearch key={lang+"-"+query.q} lang={lang} initial={(query.q||"").slice(0,120)}
            items={items.map(({id,sku,name,search})=>({id,sku,name,search}))}/>:
          <form action="/products" role="search" className="sen-search-form flex gap-2">
            <input type="hidden" name="lang" value={lang} />
            <input name="q" type="search" defaultValue={query.q ?? ""} list="suggestions"
              aria-label={t("搜索产品","Search products")} placeholder={t("搜索产品、SKU 或型号","Search products, SKU or model")}
              className="sen-search-input h-9 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-950 outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-100 md:text-xs" />
            <datalist id="suggestions">{items.map(p => <option key={p.id} value={p.sku}>{p.name}</option>)}</datalist>
            <button className="sen-search-button h-9 shrink-0 rounded-xl bg-cyan-600 px-3 text-xs font-bold text-white hover:bg-cyan-500">{t("搜索","Search")}</button>
          </form>}
        </div>
      </Container>
    </div>
  </header>;
}
