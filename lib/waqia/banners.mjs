import {initial} from './content.mjs'

// This dictionary supplies translations only. The ordered list always comes from SEN.
const translations=new Map([
  ['Networking',['网络设备','নেটওয়ার্কিং']],
  ['Medical Equipment',['医疗设备','চিকিৎসা সরঞ্জাম']],
  ['Energy',['能源','জ্বালানি']],
  ['Commercial Equipment',['商用设备','বাণিজ্যিক সরঞ্জাম']],
  ['Garments',['服装','পোশাক']],
  ['Industrial Automation',['工业自动化','শিল্প অটোমেশন']],
  ['Industrial Components',['工业零部件','শিল্প যন্ত্রাংশ']],
  ['Semiconductors',['半导体','সেমিকন্ডাক্টর']],
  ['Connected infrastructure engineered for speed and resilience.',['为高速、稳定的连接打造网络基础设施。','দ্রুত ও নির্ভরযোগ্য সংযোগের জন্য নেটওয়ার্ক অবকাঠামো।']],
  ['Clinical technology presented with clarity, safety and trust.',['清晰、安全、可靠的临床技术。','নিরাপদ ও নির্ভরযোগ্য চিকিৎসা প্রযুক্তি।']],
  ['Power, automation and efficiency for demanding operations.',['满足高强度作业需求的电力、自动化与能效方案。','উচ্চ চাহিদার কাজে বিদ্যুৎ, অটোমেশন ও জ্বালানি দক্ষতা।']],
  ['Precision Components for Industrial Applications',['工业用精密零部件','শিল্পে ব্যবহারের জন্য নির্ভুল যন্ত্রাংশ']]
])
function localized(en){
  const [zh,bn]=translations.get(en)??[en,en]
  return {en,zh,bn}
}
const photos=new Set(['medical-equipment','energy','commercial-equipment','garments','industrial-automation','industrial-components','semiconductors'])

// Old, freely editable slides have no central ID. Never match them by position.
function pictures(doc){
  return new Map(doc.slides.filter(s=>!s.title && s.image).map(s=>[s.id,s.image]))
}
export const headerImage=doc=>doc.identity.headerImage??initial.identity.headerImage
export const licenseImage=doc=>doc.identity.licenseImage??initial.identity.licenseImage

export function website(doc,categories){
  // Older publications used separate wordmark and tagline strings.
  const {name,logo,footer}=doc.identity
  const identity={name,logo,headerImage:headerImage(doc),licenseImage:licenseImage(doc),footer}
  const labels={...initial.labels,...doc.labels}
  const saved=pictures(doc)
  const slides=categories.map(({id,slug,name,tagline})=>{
    const router=slug==='networking'
    const file=router?'wireless':photos.has(slug)?slug:'shenzhen'
    return {id,title:localized(name),subtitle:localized(tagline||''),image:saved.get(id)||'',
      fallback:'/waqia/assets/'+file+'.webp',layout:router?'full':file==='shenzhen'?'photo':'category'}
  })
  if(!doc.directors){
    // Earlier saved publications can still be loaded into the current editor.
    return {...doc,identity,slides,directors:initial.directors,
      contact:{...initial.contact,...doc.contact},labels,
      responsibility:doc.responsibility.map(({id,title,body,image})=>({id,title,body,image}))}
  }
  return {...doc,identity,labels,slides}
}

// Never persist SEN titles, ordering or fallback artwork in Waqia. Keep dormant
// assignments private so reactivating a category can recover its own image.
export function storedDraft(draft,previous){
  const saved=pictures(previous)
  for(const {id,image} of draft.slides){
    if(image)saved.set(id,image)
    else saved.delete(id)
  }
  return {...draft,slides:Array.from(saved,([id,image])=>({id,image}))}
}
