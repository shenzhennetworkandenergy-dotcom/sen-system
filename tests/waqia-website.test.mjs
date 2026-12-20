import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,access} from 'node:fs/promises'
import {initial} from '../lib/waqia/content.mjs'
import {validate,fresh,change,editable} from '../lib/waqia/model.mjs'
import {website} from '../lib/waqia/banners.mjs'

import {licensePreview} from '../lib/waqia/license.mjs'

const sen=[
  {id:'a',slug:'networking',name:'Networking',tagline:'Connect',privateCost:500,stock:37},
  {id:'b',slug:'energy',name:'Energy',tagline:null}
]

test('Site definition is complete, localised and safe',async()=>{
  await validate(initial)
  for(const key of ['nav','labels'])for(const text of Object.values(initial[key]))assert.deepEqual(Object.keys(text).sort(),['bn','en','zh'])
  for(const bad of [
    {contact:{email:'broken'}},{home:{pageBanner:'javascript:alert(1)'}},
    {identity:{logo:'data:image/svg+xml,abc'}},{nav:{news:{en:'News',zh:'',bn:'সংবাদ'}}}
  ]) {
    const doc=structuredClone(initial)
    for(const k in bad)Object.assign(doc[k],bad[k])
    await assert.rejects(validate(doc))
  }
  const doc=structuredClone(initial)
  doc.slides.push({destination:'https://example.org'})
  await assert.rejects(validate(doc))
})
test('SEN alone determines banner count, order and text. Only images can be saved.',async()=>{
  const legacy={...initial,slides:[{id:'b1',image:'old',title:{en:'legacy'}}]}
  assert.deepEqual(website(legacy,[]).slides,[])
  const many=Array.from({length:10},(_,i)=>({id:'id-'+i,name:'SEN '+i,slug:'custom-'+i}))
  assert.deepEqual(website(legacy,many).slides.map(s=>s.id),many.map(c=>c.id))
  const original=fresh()
  const draft=editable(original,sen).draft
  assert.equal(draft.slides[0].title.bn,'নেটওয়ার্কিং')
  assert.equal(draft.slides[0].title.zh,'网络设备')
  assert.equal(draft.slides[0].privateCost,undefined)
  assert.equal(draft.slides[0].stock,undefined)
  for(const mutate of [
    s=>s.push(s[0]),s=>s.pop(),s=>s.reverse(),s=>{s[0].title.en='Fake'},
    s=>{s[0].id='new'},s=>{s[0].layout='photo'},s=>{s[0].image='/waqia/assets/mark.svg'},
    s=>{s[0].image='data:image/webp;base64,YQ=='}
  ]){
    const edited=structuredClone(draft)
    mutate(edited.slides)
    await assert.rejects(change(original,{action:'save',revision:0,draft:edited},sen))
  }
  const image='data:image/webp;base64,'+(await readFile(new URL('../public/waqia/assets/energy.webp',import.meta.url))).toString('base64')
  draft.slides[0].image=image
  const saved=await change(original,{action:'save',revision:0,draft},sen)
  assert.deepEqual(saved.draft.slides,[{id:'a',image}])
  assert.equal(website(saved.published,sen).slides[0].image,'')
  const published=await change(saved,{action:'publish',revision:1},sen)
  const updated=[sen[1], {...sen[0],name:'Updated name',slug:'updated'},many[0]]
  const slides=website(published.published,updated).slides
  assert.deepEqual(slides.map(s=>s.title.en),['Energy','Updated name','SEN 0'])
  assert.deepEqual(slides.map(s=>s.image),['',image,''])
  const active=[sen[1]]
  assert.equal(website(published.published,active).slides.length,1)
  assert.ok(!JSON.stringify(website(published.published,active)).includes(image))
  const visible=editable(published,active).draft
  await assert.rejects(change(published,{action:'save',revision:2,draft},active),{status:409})
  const retained=await change(published,{action:'save',revision:2,draft:visible},active)
  assert.equal(editable(retained,sen).draft.slides[0].image,image)
  draft.slides[0].image=''
  const reset=await change(retained,{action:'save',revision:3,draft},sen)
  assert.deepEqual(reset.draft.slides,[])
})

test('Trilingual Shenzhen profile and two editable board profiles',async()=>{
  const page=website(initial,sen),c=page.contact
  assert.equal(page.identity.logo,'/waqia/assets/waqia-logo.webp')
  assert.equal(page.identity.name.zh,'深圳万吉亚贸易有限公司')
  assert.equal(c.email,'szwaqia@vip.163.com')
  assert.equal(c.phone.replaceAll(' ',''),'+8618316993023')
  assert.equal(c.license,'91440300MA5ECL7M62')
  assert.equal(c.postalCode,'518000')
  assert.match(c.address.en,/Building 13B, Block A/)
  assert.match(c.address.bn,/ভবন ১৩বি, ব্লক এ/)
  assert.match(c.address.zh,/金地十路3号金地海景花园13栋303室/)
  assert.deepEqual(page.directors.map(d=>d.title.en),['Naimul Hassan','Rabeya Akter Lucky'])
  assert.deepEqual(page.directors.map(d=>d.title.zh),['爱哈森','辛北亚'])
  assert.deepEqual(page.directors.map(d=>d.image),['/waqia/assets/naimul-hassan.webp','/waqia/assets/rabeya-akter-lucky.webp'])
  for(const key of ['en','bn','zh']){
    assert.ok(c.person[key]&&c.address[key]&&page.labels.board[key])
    for(const row of [...page.about,...page.responsibility,...page.directors])assert.ok(row.title[key] && (row.body||row.role)[key])
  }
  for(const mutate of [
    p=>{p.contact.postalCode='000'},p=>{p.contact.license='123'},
    p=>{p.directors[0].image='https://example.org/image.jpg'},
    p=>{p.directors[1].image='data:image/webp;base64,YQ=='},
    p=>{p.directors[1].title.zh=''},p=>{p.about[0].id='board'},
    p=>{p.contact.privateField='unapproved'}
  ]){
    const edited=structuredClone(page)
    mutate(edited)
    await assert.rejects(validate(edited,sen))
  }
  const old=structuredClone(initial)
  delete old.directors
  delete old.contact.license
  delete old.labels.board
  old.contact.email='existing@example.org'
  old.identity.logo='/waqia/assets/mark.svg'
  old.responsibility[0].date='2026-12-20'
  const restored=website(old,sen)
  await validate(restored,sen)
  assert.equal(restored.contact.email,old.contact.email)
})

test('The header is independent of the logo, multilingual and protected during restore and publish',async()=>{
  const state=fresh()
  const draft=editable(state,sen,true).draft
  const legacy=structuredClone(initial)
  delete legacy.identity.headerImage
  delete legacy.identity.licenseImage
  Object.assign(legacy.identity,{tagline:{en:'SHENZHEN'},wordmark:'WAQIA'})
  assert.deepEqual(website(legacy,sen).identity,draft.identity)
  assert.equal(draft.identity.headerImage,'/waqia/assets/waqia-header.webp')
  assert.equal(draft.identity.licenseImage,'/waqia/assets/license-view.webp')
  const raw=await readFile(new URL('../public/waqia/assets/wireless.webp',import.meta.url))
  draft.identity.headerImage='data:image/webp;base64,'+raw.toString('base64')
  const request={action:'save',revision:0,draft,canManageIdentity:true}
  await assert.rejects(change(state,request,sen),{status:403})
  const saved=await change(state,request,sen,true)
  assert.equal(saved.draft.identity.logo,initial.identity.logo)
  assert.equal(saved.published.identity.headerImage,initial.identity.headerImage)
  assert.equal(editable(saved,sen).identityPending,true)
  for(const action of ['publish','discard'])await assert.rejects(change(saved,{action,revision:1},sen),{status:403})
  const live=await change(saved,{action:'publish',revision:1},sen,true)
  assert.equal(live.published.identity.headerImage,draft.identity.headerImage)
  assert.equal(editable(live,sen).canRestore,false)
  await assert.rejects(change(live,{action:'restore',revision:2},sen),{status:403})
  const restored=await change(live,{action:'restore',revision:2},sen,true)
  assert.equal(restored.draft.identity.headerImage,initial.identity.headerImage)
  assert.deepEqual(restored.published,live.published)
})

test('License replacements require a server-watermarked image and leave no original or proof in the site',async()=>{
  const sharp=(await import('sharp')).default
  const raw=await sharp({create:{width:1200,height:1000,channels:3,background:'white'}}).webp().toBuffer()
  const state=fresh()
  const draft=editable(state,sen,true).draft
  const {image,proof}=await licensePreview(new File([raw],'sample.webp'),0)
  const marked=sharp(Buffer.from(image.split(',')[1],'base64'))
  const {width,height}=await marked.metadata()
  assert.ok(width<=780&&height<=640)
  assert.ok((await marked.stats()).channels[0].min<175)
  await assert.rejects(licensePreview(new File(['not a scan'],'bad.jpg'),0))
  const req={action:'save',revision:0,draft,licenseProof:proof}
  draft.identity.licenseImage='data:image/webp;base64,'+raw.toString('base64')
  await assert.rejects(change(state,req,sen,true),/watermark/)
  draft.identity.licenseImage=image
  await assert.rejects(change(state,req,sen),{status:403})
  await assert.rejects(change(state,{...req,licenseProof:''},sen,true),/watermark/)
  const next=await change(state,req,sen,true)
  assert.equal(next.draft.identity.licenseImage,image)
  assert.equal(next.published.identity.licenseImage,initial.identity.licenseImage)
  const published=await change(next,{action:'publish',revision:1},sen,true)
  assert.equal(published.published.identity.licenseImage,image)
  assert.equal(published.published.identity.headerImage,initial.identity.headerImage)
  assert.ok(!JSON.stringify(published).includes(proof))
  assert.ok(!JSON.stringify(published).includes(raw.toString('base64')))
})


test('All default images resolve to release assets and the license is the limited copy', async()=>{
  const files=new Set(JSON.stringify(website(initial,sen)).match(/\/waqia\/assets\/[\w.-]+/g))
  assert.ok(files.size > 10)
  for(const file of files)await access(new URL('../public'+file,import.meta.url))
  const sharp=(await import('sharp')).default
  const marked=await sharp(await readFile(new URL('../public'+initial.identity.licenseImage,import.meta.url))).metadata()
  assert.equal(marked.format,'webp')
  assert.ok(marked.width<=780&&marked.height<=640&&!marked.exif)
})
