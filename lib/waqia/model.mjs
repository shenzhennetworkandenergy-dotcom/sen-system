
import { initial } from './content.mjs'
import { website, storedDraft, headerImage, licenseImage } from './banners.mjs'
import { approvedLicense } from './license.mjs'
import { isDeepStrictEqual } from 'node:util'
import sharp from 'sharp'

export const maximum = 9_000_000
const sameImages=(a,b)=>headerImage(a)===headerImage(b)&&licenseImage(a)===licenseImage(b)
export const fresh = () => ({revision:0,draft:initial,published:initial,previous:null,updatedAt:null})
export const editable = ({revision,draft,published,previous,updatedAt},categories,canManageIdentity=false) =>
  ({revision,draft:website(draft,categories),updatedAt,canManageIdentity,
    identityPending:!sameImages(draft,published),
    canRestore:!!previous&&(canManageIdentity||sameImages(previous,draft)),
    changed:!isDeepStrictEqual(draft,published)})

export class InputError extends Error {
  constructor(message, status=400){super(message);this.status=status}
}
function requireValue(value, field) {
  if (!value) throw new InputError('Please check ' + field + '.')
}
const originals = new Set(JSON.stringify(initial).match(/\/waqia\/assets\/[\w.-]+/g))
originals.add('/waqia/assets/mark.svg') // Previously published preview logo.
function validateObject(item, sample, path, images) {
  requireValue(item && typeof item==='object' && !Array.isArray(item) &&
    Object.keys(item).length===Object.keys(sample).length, path)
  for(const [key, ref] of Object.entries(sample)){
    const field = path+' / '+key
    const val = item[key]
    if(typeof ref==='object'){
      validateObject(val,ref,field,images)
      continue
    }
    requireValue(typeof val==='string',field)
    const portrait=path.startsWith('directors ') && key==='image'
    if(portrait || (/image|banner|logo|qr/i.test(key) && (ref.startsWith('/waqia/') || key==='qr'))){
      if((key==='qr'||portrait) && !val)continue
      if(key==='headerImage')requireValue(val===initial.identity.headerImage||val.startsWith('data:image/webp;base64,'),field)
      if(key==='licenseImage')requireValue(val===initial.identity.licenseImage||val.startsWith('data:image/webp;base64,'),field)
      if(portrait)requireValue(initial.directors.some(d=>d.image===val)||val.startsWith('data:image/webp;base64,'),field)
      if(originals.has(val))continue
      requireValue(val.length<401000 && /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(val),field)
      images.add(val)
    } else {
      requireValue(val.trim() && val.length<=(/body/.test(path)?10000:/intro/.test(path)?1000:/address/.test(path)?480:220),field)
      if(key==='license')requireValue(/^[A-Z0-9]{18}$/.test(val),field)
      if(key==='postalCode')requireValue(/^\d{6}$/.test(val),field)
      if(key==='email')requireValue(/^[^\s@?&#]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(val),field)
      if(key==='phone')requireValue(/^[+\d ()-]{5,28}$/.test(val),field)
      if(key==='interval')requireValue(/^(?:[3-9]|[12]\d|30)$/.test(val),field+' (3–30 seconds)')
      if(key==='date')requireValue(/^\d{4}-\d\d-\d\d$/.test(val) && Number.isFinite(Date.parse(val)),field)
      if(key==='id')requireValue(/^[a-z0-9-]{1,44}$/.test(val),field)
    }
  }
}
export async function validate(doc,categories=[]){
  requireValue(doc && typeof doc==='object' && Object.keys(doc).length===Object.keys(initial).length,'site')
  const images=new Set()
  for(const [group,sample] of Object.entries(initial)){
    const items=doc[group]
    if(group==='slides'){
      const expected=website(initial,categories).slides
      if(!Array.isArray(items) || items.length!==expected.length ||
        expected.some((row,i)=>!isDeepStrictEqual(row,{...items[i],image:''}))){
        throw new InputError('SEN categories changed. Reload the website panel before saving.',409)
      }
      for(const {image} of items){
        if(image==='')continue
        requireValue(typeof image==='string' && image.startsWith('data:image/webp;base64,'),'category banner')
        validateObject({image},{image:'/waqia/'},'category banner',images)
      }
      continue
    }
    if(!Array.isArray(sample)){
      validateObject(items,sample,group,images)
      continue
    }
    requireValue(Array.isArray(items) && items.length>0 && items.length<=100, group)
    const seen=new Set()
    for(const [idx,item] of items.entries()){
      validateObject(item,sample[0],group+' '+(idx+1),images)
      if(group==='about')requireValue(item.id!=='board','About Us page ID')
      requireValue(!seen.has(item.id),group+' duplicate ID')
      seen.add(item.id)
    }
  }
  for(const p of doc.products)requireValue(doc.categories.some(c=>p.category===c.id),'product category')
  for(const src of images){
    try{
      const raw=Buffer.from(src.slice(src.indexOf(',')+1),'base64')
      const metadata=await sharp(raw,{limitInputPixels:24000000}).metadata()
      if(metadata.format!=='webp' || raw.length>300000 || raw.readUInt32LE(4)+8!==raw.length)throw Error()
    } catch {throw new InputError('Upload this image again.')}
  }
}

export async function change(state,body,categories,canManageIdentity=false){
  if(body?.revision!==state.revision)throw new InputError('This site was edited in another window. Reload before editing.',409)
  const next={...state,revision:state.revision+1,updatedAt:new Date().toISOString()}
  switch(body.action){
    case 'save':
      await validate(body.draft,categories)
      next.draft=storedDraft(body.draft,state.draft)
      break
    case 'publish':
      if(isDeepStrictEqual(state.draft,state.published))throw new InputError('No saved changes to publish.')
      next.previous=state.published
      next.published=state.draft
      break
    case 'restore':
      if(!state.previous)throw new InputError('There is no previous publication.')
      next.draft=state.previous
      break
    case 'discard': next.draft=state.published; break
    default: throw new InputError('Unknown action.')
  }
  if(!canManageIdentity && (!sameImages(state.draft,next.draft)||!sameImages(state.published,next.published))){
    throw new InputError('Only an authorized SEN super admin can change the header or license image.',403)
  }
  if(body.action==='save' && licenseImage(next.draft)!==licenseImage(state.draft) &&
    !approvedLicense(licenseImage(next.draft),state.revision,body.licenseProof)){
    throw new InputError('Upload the license again to apply the required watermark.')
  }
  return next
}

export async function readBody(request){
  const file=['image','license','header'].includes(request.headers.get('x-waqia'))
  const limit=file?4000000:maximum
  if(!request.body || Number(request.headers.get('content-length'))>limit)throw new InputError('Request too large.',413)
  const chunks=[]
  let size=0
  for await(const bytes of request.body){
    size+=bytes.length
    if(size>limit)throw new InputError('Request too large.',413)
    chunks.push(bytes)
  }
  const raw=Buffer.concat(chunks)
  if(file)return new File([raw],'upload')
  try{return JSON.parse(raw.toString('utf8'))}catch{throw new InputError('Invalid request.')}
}
