import {styleChanged} from "./sites.mjs"
import sharp from "sharp"
import { change, editable } from "../../lib/waqia/model.mjs"
import { licensePreview } from "../../lib/waqia/license.mjs"
import { categories } from "./catalog.mjs"
import { check, membership, permitted, record } from "./operations.mjs"

async function image(file) {
  check(file.size<=3000000,"image")
  const src=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:16000000})
  const meta=await src.metadata()
  check(["jpeg","png","webp"].includes(meta.format)&&!(meta.pages>1),"image")
  const bytes=await src.rotate().resize(1500,900,{fit:"inside",withoutEnlargement:true}).webp({quality:78}).toBuffer()
  check(bytes.length<299000,"image")
  return "data:image/webp;base64,"+bytes.toString("base64")
}
export async function editSite(work,form) {
  const role=membership(work,form.branch), revision=work.revision
  check(permitted(role,"website"),"denied")
  check(revision===Number(form.revision),"stale")
  const b=work.branches[form.branch], state=b.site
  const lang=form.locale
  check(lang==="en" || (b.country==="CN" && lang==="zh"))
  const action=form.op
  const body={action,revision:state.revision}
  const design={...state.design,draft:structuredClone(state.design.draft)}
  const current=design.draft
  if(action==="save"){
    if(form.color!==undefined){
      check(/^#[0-9a-f]{6}$/i.test(form.color)&&["globe","split","cover"].includes(form.layout)&&["off","soft","zoom"].includes(form.motion))
      check(form.headline.trim().length>0 && form.headline.length<=90)
      current.color=form.color
      current.layout=form.layout
      current.motion=form.motion
      current.headline[lang]=form.headline.trim()
    }
    const draft=structuredClone(editable(state,categories).draft)
    draft.home.intro[lang]=form.about.trim()
    draft.news[0].title[lang]=form.news.trim()
    draft.news[0].body[lang]=form.story.trim()
    if(form.email!==undefined){
      draft.contact.email=form.email.trim()
      draft.contact.phone=form.phone.trim()
      draft.contact.address[lang]=form.address.trim()
    }
    if(form.picture?.size)current.backdrop=await image(form.picture)
    if(form.logo?.size)draft.identity.logo=await image(form.logo)
    if(form.banner?.size){
      const slide=draft.slides.find(s=>s.id===form.category)
      check(slide)
      slide.image=await image(form.banner)
    }
    if(form.header?.size||form.license?.size)check(role==="central"&&b.id==="sz","denied")
    if(form.header?.size)draft.identity.headerImage=await image(form.header)
    if(form.license?.size){
      const proof=await licensePreview(form.license,state.revision)
      draft.identity.licenseImage=proof.image
      body.licenseProof=proof.proof
    }
    body.draft=draft
  }else if(action==="publish"){
    design.previous=design.published
    design.published=design.draft
  }else if(action==="restore"){
    check(design.previous)
    design.draft=design.previous
  }else if(action==="discard")design.draft=design.published
  const designOnly=action==="publish" && styleChanged(state) && !editable(state,categories).changed
  const next=designOnly?{...state,previous:state.published,updatedAt:new Date().toISOString(),revision:state.revision+1}
    :await change(state,body,categories,role==="central")
  next.design=design
  check(work.revision===revision,"stale")
  b.site=next
  record(work,b.id,action,String(next.revision))
}
