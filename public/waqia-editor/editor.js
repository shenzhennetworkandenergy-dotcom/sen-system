
const find=id=>document.getElementById(id)
const api='/api/waqia/manage'
const local=document.documentElement.hasAttribute('data-local')
const languages={en:'English',zh:'中文',bn:'বাংলা'}
const groups={home:'Home page',identity:'Logo & footer',slides:'Category banners',nav:'Navigation',categories:'Product categories',products:'Products',about:'About Us',directors:'Board of Directors',contact:'Contact Us',news:'News',responsibility:'Responsibility',services:'EMS + Turnkey',labels:'Buttons & labels'}
const titles={person:'Contact person',phone:'Telephone (with country code)',phoneLabel:'Telephone label',address:'Shenzhen office address',postalCode:'Postcode',license:'Business license no.',interval:'Slide duration in seconds (3–30)',profileImage:'Company profile photo',newsImage:'News photo',responsibilityImage:'Responsibility photo',pageBanner:'Inner page background',productBanner:'Product background',email:'Email',qr:'Contact QR code (optional)',logo:'Brand icon',image:'Image',body:'Page text',intro:'Company profile summary'}
let state,doc,dirty=false,busy=false,group='home',index=0,lang='en'
let previewPage=''
let licenseProof=''
const walkthrough={
  background:['home','pageBanner','About Us ও অন্যান্য পাতার উপরের ছবি এখানে বদলান। Preview চাপলে About Us খুলবে। পণ্যের পাতার জন্য নিচে Product background আছে।'],
  about:['about','body','উপরে About Waqia বা অন্য পাতা আর ভাষা বাছুন। Page text-এ নতুন লেখা দিন। Preview দিয়ে যাচাই করে Save draft চাপুন।']
}
function openGuide(){
  const topic=location.hash.slice(1)
  const shortcuts={logo:'identity',header:'identity',license:'directors',banner:'slides',directors:'directors',contact:'contact'}
  if(Object.hasOwn(shortcuts,topic) && doc && !busy){
    group=shortcuts[topic]
    index=0
    previewPage=''
    render()
    if(group==='identity')scrollTo(0,0)
    else find(topic==='license'?'license':'fields').scrollIntoView({block:'start'})
    return
  }
  if(!local||!doc||busy||!Object.hasOwn(walkthrough,topic))return
  group=walkthrough[topic][0]
  index=0
  previewPage=topic==='background'?'about':''
  render()
  requestAnimationFrame(()=>find('help-field')?.scrollIntoView({block:'center'}))
}
if(local){
  find('guide').hidden=false
  find('guide').onclick=e=>{if(e.target.hash && e.target.hash===location.hash)openGuide()}
}
window.addEventListener('hashchange',openGuide)
const current=()=>Array.isArray(doc[group])?doc[group][index]:doc[group]
const el=(tag,attrs={})=>Object.assign(document.createElement(tag),attrs)
function button(text,onclick,disabled=false){
  return el('button',{type:'button',textContent:text,onclick,disabled})
}
function choose(options,value,fn,title){
  const select=el('select')
  select.setAttribute('aria-label',title)
  for(const [id,label] of options)select.add(new Option(label,id))
  select.value=value
  select.onchange=()=>fn(select.value)
  return select
}
function status(message,error=false){
  find('status').className=error?'error':''
  find('status').textContent=message|| (dirty?'Unsaved edits':state?.changed?'Draft saved · Unpublished changes':'Published version')+' · v'+(state?.revision||0)
  const locked=state?.identityPending&&!state.canManageIdentity
  find('publish').disabled=busy||dirty||!state?.changed||locked
  find('save').disabled=busy||!dirty
  find('preview').disabled=busy||!doc
  find('discard').disabled=busy||locked||(!dirty&&!state?.changed)
  find('restore').disabled=busy||!state?.canRestore
  find('logo-upload').disabled=busy||!doc
  find('undo-logo').disabled=busy
  find('header-upload').disabled=busy||!state?.canManageIdentity
  find('undo-header').disabled=busy
  document.querySelector('main').inert=busy
}
function edited(){dirty=JSON.stringify(state.draft)!==JSON.stringify(doc);status()}
function confirmAction(message){
  const d=find('ask')
  d.querySelector('p').textContent=message
  d.returnValue='no'
  d.showModal()
  return new Promise(resolve=>{d.onclose=()=>resolve(d.returnValue==='yes')})
}
async function request(action,file){
  const options=action?{method:'POST',headers:{'X-Waqia':file?action:'edit','Content-Type':file?file.type:'application/json'},body:file||JSON.stringify({action,revision:state.revision,draft:action==='save'?doc:undefined,licenseProof:action==='save'?licenseProof:undefined})}:{}
  const res=await fetch(api,{...options,cache:'no-store'})
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Reopen the website panel and sign in again.')
  const result=await res.json()
  if(!res.ok)throw Error(result.error)
  return result
}
async function commit(action){
  if(busy)return
  const prompt={publish:local?'Publish the saved draft to this computer only?':'Publish the saved draft for Waqia visitors?',restore:'Replace the draft with the previous publication? Visitors will see no change until you publish.',discard:'Replace the current draft with the published version?'}
  if(prompt[action]&&!await confirmAction(prompt[action]))return
  busy=true
  status('Working…')
  try{
    const selected=group==='slides'&&doc?current()?.id:null
    state=await request(action)
    doc=structuredClone(state.draft)
    licenseProof=''
    dirty=false
    index=group==='slides'?Math.max(0,doc.slides.findIndex(s=>s.id===selected)):
      Math.min(index,Array.isArray(doc[group])?doc[group].length-1:0)
    busy=false
    render()
    if(!action)openGuide()
    if(action==='publish')status(local?'Published locally · Refresh the website to view':'Published · v'+state.revision)
  }catch(error){busy=false;status(error.message,true)}
}
function showLogo(){
  const {logo,headerImage}=doc.identity
  for(const [id,src] of [['logo-image',logo],['header-image',headerImage]]){
    const image=find(id)
    if(image.getAttribute('src')!==src)image.src=src
    image.hidden=false
  }
  find('header').hidden=!state.canManageIdentity
  if(local&&location.port==='4174'&&!state.canManageIdentity){
    for(const id of ['header','license']){
      const shortcut=find('guide').querySelector('a[href="#'+id+'"]')
      if(shortcut)shortcut.href='http://sen.localhost:4180/admin/website/waqia#'+id
    }
  }
  find('undo-logo').hidden=logo===state.draft.identity.logo
  find('undo-header').hidden=headerImage===state.draft.identity.headerImage
}
function undoImage(key){
  doc.identity[key]=state.draft.identity[key]
  if(key==='licenseImage')licenseProof=''
  edited()
  render()
}
function identityUpload(key,action){
  return async event=>{
    const input=event.currentTarget
    const file=input.files[0]
    input.value=''
    if(!file||busy||!doc||(key!=='logo'&&!state.canManageIdentity))return
    if(file.size>4000000)return status('Use a file up to 4 MB.',true)
    busy=true
    status(action==='license'?'Preparing watermarked copy…':'Preparing image…')
    try{
      const result=await request(action,file)
      doc.identity[key]=result.image
      if(key==='licenseImage')licenseProof=result.proof
      busy=false
      edited()
      render()
    }catch(error){busy=false;status(error.message,true)}
  }
}
find('undo-logo').onclick=()=>undoImage('logo')
find('undo-header').onclick=()=>undoImage('headerImage')
find('logo-upload').onchange=identityUpload('logo','image')
find('header-upload').onchange=identityUpload('headerImage','header')
function imageField(key,record){
  const box=el('div',{className:'field-image'})
  const portrait=group==='directors'
  const banner=group==='slides'
  if(record[key]||banner)box.append(el('img',{src:record[key]||record.fallback,alt:banner?record.title[lang]:''}))
  const input=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp'})
  input.setAttribute('aria-label',portrait?'Upload photo for '+record.title.en:banner?'Upload banner for '+record.title[lang]:'Replace '+(titles[key]||key))
  input.onchange=async()=>{
    const file=input.files[0]
    if(!file)return
    if(file.size>4000000){input.value='';return status('Use a file under 4 MB.',true)}
    busy=true
    status('Preparing photo…')
    try{
      record[key]=(await request('image',file)).image
      if(group==='home')previewPage=key==='pageBanner'?'about':key==='productBanner'?'products':''
      busy=false
      edited()
      render()
    }catch(error){busy=false;input.value='';status(error.message,true)}
  }
  if(portrait){
    const picker=el('label',{className:'logo-picker',textContent:'ছবি আপলোড · Upload photo'})
    picker.append(input)
    box.append(picker)
    const saved=state.draft.directors.find(d=>d.id===record.id)?.image||''
    if(record.image!==saved)box.append(button('Undo photo change',()=>{record.image=saved;edited();render()}))
    else if(saved)box.append(button('Remove photo',()=>{record.image='';edited();render()}))
  }else if(banner){
    const picker=el('label',{className:'logo-picker',textContent:'ছবি আপলোড · Upload banner'})
    picker.append(input)
    box.append(picker)
    const saved=state.draft.slides[index].image
    if(record.image!==saved)box.append(button('Undo upload',()=>{record.image=saved;edited();render()}))
    else if(saved)box.append(button('Use default image',()=>{record.image='';edited();render()}))
  }else box.append(input)
  box.append(el('p',{textContent:'JPG, PNG or WebP · up to 4 MB'+(banner?' · Recommended 1600 × 480':'')}))
  if(key==='qr'&&record[key])box.append(button('Remove QR code',()=>{record[key]='';edited();render()}))
  return box
}
function field(key,record){
  const value=record[key],translated=typeof value==='object'
  const title=group==='directors'&&key==='title'?'Director name':titles[key]||key.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase())
  const label=el('label',{textContent:title+(translated?' · '+languages[lang]:'')})
  if(/image|banner|logo|qr/i.test(key) && !translated)return [label,imageField(key,record)]
  const set=v=>{if(translated)value[lang]=v;else record[key]=v;if(group==='identity')showLogo();edited()}
  let input
  if(key==='category')input=choose(doc.categories.map(c=>[c.id,c.title[lang]]),value,set,title)
  else{
    const rows=key==='body'?8:key==='intro'?5:key==='address'?4:0
    input=rows?el('textarea',{rows}):el('input',{type:key==='date'?'date':key==='interval'?'number':'text'})
    input.value=translated?value[lang]:value
    input.maxLength=key==='body'?10000:key==='intro'?1000:key==='address'?480:key==='license'?18:key==='postalCode'?6:220
    input.oninput=()=>set(input.value)
  }
  label.append(input)
  return [label]
}
function collection(list){
  const box=el('div',{className:'tools'})
  const move=offset=>{
    const next=index+offset
    ;[list[next],list[index]]=[list[index],list[next]]
    index=next
    edited();render()
  }
  box.append(choose(list.map((row,i)=>[i,(i+1)+' · '+row.title[lang]]),index,v=>{index=Number(v);render()},groups[group]),
    button('↑',()=>move(-1),index===0),button('↓',()=>move(1),index===list.length-1),
    button('+ Add',()=>{
      const row=structuredClone(current())
      row.id=crypto.randomUUID()
      row.title={en:'',zh:'',bn:''}
      for(const key of ['body','subtitle'])if(row[key])row[key]={en:'',zh:'',bn:''}
      if(row.date)row.date=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'})
      index=list.push(row)-1
      edited();render()
    },list.length>=100),
    button('Remove',async()=>{
      const row=current()
      if(group==='categories' && doc.products.some(p=>p.category===row.id))return status('Move these products to another category first.',true)
      if(!await confirmAction('Remove this entry from all three languages in your draft?'))return
      list.splice(index,1)
      index=Math.max(0,index-1)
      edited();render()
    },list.length===1))
  return box
}
function bannerEditor(fields){
  const list=doc.slides
  const heading=fields.querySelector('h2')
  heading.append(el('span',{className:'sen-count',textContent:'SEN · '+list.length}))
  fields.append(el('p',{lang:'bn',textContent:list.length?
    'ক্যাটাগরির নাম ও ক্রম SEN থেকে আসে। ক্যাটাগরি বেছে পুরো ব্যানার আপলোড করুন। তিন ভাষাতেই একই ছবি দেখাবে।':
    'SEN-এ এখন কোনো সক্রিয় ব্যবসার ক্যাটাগরি নেই।'}))
  if(!list.length)return
  const grid=el('div',{className:'banner-editor'})
  const choices=el('div',{className:'category-list'})
  list.forEach((row,i)=>{
    const choice=button('',()=>{index=i;render()})
    choice.setAttribute('aria-pressed',String(index===i))
    choice.append(el('span',{textContent:String(i+1).padStart(2,'0')}),document.createTextNode(row.title[lang]))
    if(row.image)choice.append(el('span',{textContent:'✓',title:'Custom banner'}))
    choices.append(choice)
  })
  const row=current()
  const detail=el('div',{className:'category-detail'})
  const summary=el('div')
  summary.append(el('strong',{textContent:row.title[lang]}),
    el('span',{textContent:row.image?'Custom banner':'Default image'}))
  detail.append(summary,imageField('image',row))
  grid.append(choices,detail)
  fields.append(grid)
}
function licenseEditor(){
  const box=el('div',{id:'license'})
  box.append(el('h3',{textContent:'Business license · ব্যবসায়িক লাইসেন্স'}),
    el('p',{lang:'bn',textContent:'ওয়েবসাইটে শুধু ছোট আকারের ওয়াটারমার্কসহ কপি দেখা যাবে। দর্শক স্ক্রিনশট নিতে পারেন।'}),
    el('img',{src:doc.identity.licenseImage,alt:'Watermarked business license'}))
  if(state.canManageIdentity){
    const picker=el('label',{className:'logo-picker',textContent:'লাইসেন্স পরিবর্তন · Replace license'})
    picker.append(el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',onchange:identityUpload('licenseImage','license')}))
    box.append(picker)
    if(doc.identity.licenseImage!==state.draft.identity.licenseImage)box.append(button('Undo license change',()=>undoImage('licenseImage')))
    box.append(el('p',{textContent:'PNG, JPG, WebP · up to 4 MB · Save draft, then review before publishing.'}))
  }else box.append(el('p',{textContent:'Only the SEN super admin can replace this license.'}))
  return box
}
function directorEditor(fields){
  fields.append(el('p',{lang:'bn',textContent:'প্রত্যেক পরিচালকের নামের নিচে তাঁর ছবি আপলোড করুন। নাম ও পদবি বদলাতে ওপরে ভাষা বাছুন। একই ছবি তিনটি ভাষায় দেখা যাবে।'}))
  const grid=el('div',{className:'director-editor'})
  for(const row of doc.directors){
    const card=el('div')
    card.append(el('h3',{textContent:row.title.en}),imageField('image',row),
      ...field('title',row),...field('role',row))
    grid.append(card)
  }
  fields.append(grid,licenseEditor())
}
function render(){
  showLogo()
  for(const [id,choices,active,select] of [
    ['sections',groups,group,k=>{
      if(location.hash)history.replaceState(null,'',location.pathname+location.search)
      group=k;index=0;previewPage='';scrollTo(0,0)
    }],
    ['tabs',languages,lang,k=>{lang=k}]
  ]){
    find(id).replaceChildren(...Object.entries(choices).map(([key,name])=>{
      const b=button(name,()=>{select(key);render()})
      if(active===key)b.className='active'
      return b
    }))
  }
  const fields=find('fields')
  fields.replaceChildren(el('h2',{textContent:groups[group]}))
  if(state.identityPending&&!state.canManageIdentity){
    fields.append(el('p',{textContent:'A change to the header or license is awaiting the SEN super admin. Only they can publish or discard it.'}))
  }
  if(group==='identity'){
    fields.append(el('p',{lang:'bn',textContent:'ওপরে লোগো পরিবর্তন চাপুন। লোগোর পাশের ছবিটি বদলাতে SEN সুপার অ্যাডমিনের Header image ব্যবহার করুন। তিন ভাষায় একই ছবি দেখাবে।'}))
  }
  if(group==='slides'||group==='directors'){
    if(group==='slides')bannerEditor(fields)
    else directorEditor(fields)
    status()
    return
  }
  if(Array.isArray(doc[group]))fields.append(collection(doc[group]))
  const hint=local && Object.hasOwn(walkthrough,location.hash.slice(1)) && walkthrough[location.hash.slice(1)]
  const keys=group==='identity'?['name','footer']:Object.keys(current())
  for(const key of keys)if(key!=='id'){
    const nodes=field(key,current())
    if(hint && hint[0]===group && hint[1]===key){
      const block=el('div',{id:'help-field'})
      block.append(el('p',{lang:'bn',textContent:hint[2]}),...nodes)
      fields.append(block)
    }else fields.append(...nodes)
  }
  status()
}
const viewer=find('viewer'),frame=viewer.querySelector('iframe')
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==frame.contentWindow||e.data!=='waqia-ready')return
  frame.contentWindow.postMessage({type:'waqia-preview',draft:doc,lang,index:group==='slides'?index:0},location.origin)
})
find('preview').onclick=()=>{
  const dest=group==='directors'?'about/board':group==='categories'?'products/'+current().id:group==='contact'?group:group!=='slides'&&Array.isArray(doc[group])?group+'/'+current().id:'home'
  frame.src='/waqia/index.html?preview#'+(previewPage||dest)
  viewer.showModal()
}
find('close').onclick=()=>viewer.close()
viewer.onclose=()=>frame.src='about:blank'
for(const id of ['save','discard','publish','restore'])find(id).onclick=()=>commit(id)
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
find('mode').textContent=local?'Local preview only':'SEN administration'
find('publish').textContent=local?'Publish locally':'Publish'
commit()
