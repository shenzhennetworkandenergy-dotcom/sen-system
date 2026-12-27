import { SitePicker } from "./hub"
import { styleChanged } from "./sites.mjs"
import { categories } from "./catalog.mjs"
import { editable } from "../../lib/waqia/model.mjs"
import { Form, Picture } from "./forms"

export function Editor({ctx}){
  const {t,b,role,locale,link}=ctx
  const design=b.site.design.draft
  const {draft:d,changed:contentChanged,canRestore,revision}=editable(b.site,categories,role==="central")
  const changed=contentChanged||styleChanged(b.site)
  const image=(key,title,src)=><label>{title}{src&&<Picture className="thumb" src={src}/>}
    <input type="file" accept="image/png,image/jpeg,image/webp" name={key}/></label>
  return <>
    <SitePicker ctx={ctx} view="website"/>
    <div className="panel toolbar">
      <b>{b.name} · v{revision} · {changed?t("未发布","Unpublished"):t("已同步","Up to date")}</b>
      {b.country==="CN"&&["zh","en"].map(l=><a key={l} className={l===locale?"selected":""} href={link("website",{locale:l})}>{l==="zh"?"中文":"English"}</a>)}
      <a href={link("preview")}>{t("预览","Preview")}</a>
      <a href={link("home",{lang:locale})}>{t("查看发布版本","View published")}</a>
      <Form ctx={ctx} op="restore"><button className="muted" disabled={!canRestore}>{t("还原到草稿","Restore previous draft")}</button></Form>
      <Form ctx={ctx} op="publish"><button disabled={!changed}>{t("发布草稿到本机","Publish saved draft locally")}</button></Form>
    </div>
    <Form ctx={ctx} op="save" className="grid duo">
      <section className="panel stack">
        <h2>{t("页面内容","Page content")} · {locale.toUpperCase()}</h2>
        <label>{t("关于我们","About us")}<textarea name="about" rows="4" required maxLength="1000" defaultValue={d.home.intro[locale]}/></label>
        <label>{t("新闻标题","News headline")}<input name="news" required maxLength="220" defaultValue={d.news[0].title[locale]}/></label>
        <label>{t("新闻内容","News story")}<textarea name="story" rows="3" required defaultValue={d.news[0].body[locale]}/></label>
        <>
          <label>{t("电话","Phone")}<input name="phone" required defaultValue={d.contact.phone}/></label>
          <label>{t("邮箱","Email")}<input type="email" name="email" required defaultValue={d.contact.email}/></label>
          <label>{t("地址","Address")}<textarea name="address" rows="3" required defaultValue={d.contact.address[locale]}/></label>
        </>
        <button>{t("保存草稿并预览","Save draft & preview")}</button>
      </section>
      <section className="panel stack">
        <h2>{t("外观","Appearance")}</h2>
        <label>{t("首页标题","Home headline")}<input required name="headline" maxLength="90" defaultValue={design.headline[locale]}/></label>
        <div className="themes">
          {["globe","split","cover"].map((key,i)=><label key={key}>
            <input type="radio" name="layout" value={key} defaultChecked={key===design.layout}/>
            <span className={"mini mini-"+key} style={{"--tone":design.color}}/>
            {[t("地球","Globe"),t("分栏","Split"),t("封面","Cover")][i]}
          </label>)}
        </div>
        <div className="actions">
          <label>{t("主题色","Brand color")}<input type="color" name="color" defaultValue={design.color}/></label>
          <label>{t("入场效果","Entrance effect")}<select name="motion" defaultValue={design.motion}>
            <option value="off">{t("关闭","None")}</option>
            <option value="soft">{t("淡入","Fade in")}</option>
            <option value="zoom">{t("缩放","Zoom")}</option>
          </select></label>
        </div>
        <h2>{t("网站图片","Site images")}</h2>
        {image("picture",t("首页背景","Home background"),design.backdrop)}
        {image("logo",t("公司标志","Logo"),b.id==="sz"||d.identity.logo.startsWith("data:")?d.identity.logo:"/brand/sen-official-logo.png")}
        {role==="central"&&b.id==="sz"&&<>
          {image("header",t("标志旁的公司名称","Company image beside logo"),d.identity.headerImage)}
          {image("license",t("营业执照 · 自动加水印","Business license · automatic watermark"),d.identity.licenseImage)}
        </>}
        <label>{t("业务分类","Business category")}<select name="category">
          {d.slides.map(s=><option key={s.id} value={s.id}>{s.title[locale]}</option>)}</select></label>
        {image("banner",t("分类图片","Category image"))}
        <button>{t("预览外观","Save appearance & preview")}</button>
      </section>
    </Form>
  </>
}
