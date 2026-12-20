
const site=document.querySelector('#site')
const langs={en:'English',zh:'中文',bn:'বাংলা'}
const icons={
  next:'M9 4l8 8-8 8',previous:'M15 4l-8 8 8 8',down:'M6 9l6 6 6-6',top:'M5 15l7-7 7 7',
  mail:'M2 5h20v14H2z M2 6l10 8L22 6',phone:'M3 14v-3a9 9 0 0 1 18 0v4M3 11h4v7H5q-2 0-2-2z M21 11h-4v7h2q2 0 2-2z M19 18q0 4-8 3',
  menu:'M2 5h20M2 12h20M2 19h20',close:'M4 4l16 16M4 20L20 4',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  qr:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4v4M14 20v1M21 14v1',
  play:'M7 4l12 8-12 8z',pause:'M8 4v16M16 4v16'
}
const icon=name=>`<svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${icons[name]}"/></svg>`
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let data, lang='en', slide=0, timer, query='', paused=matchMedia('(prefers-reduced-motion: reduce)').matches
const requestedLanguage=new URLSearchParams(location.search).get('lang')
if(Object.hasOwn(langs,requestedLanguage))lang=requestedLanguage
const draftMode=location.search==='?preview' && window.parent!==window
const tr=v=>esc(v?.[lang])
const nav=k=>tr(data.nav[k])
const label=k=>tr(data.labels[k])
const link=(to,text,cls='')=>`<a class="${cls}" href="#${esc(to)}">${text}</a>`
const picture=(src,alt='')=>`<img src="${esc(src)}" alt="${alt}">`
const route=()=>location.hash.slice(1).split('/')
const date=value=>value?`<time datetime="${esc(value)}">${lang==='bn'?value.replace(/\d/g,n=>'০১২৩৪৫৬৭৮৯'[n]):esc(value)}</time>`:''
const action=(key,symbol=key)=>`<button type="button" data-act="${key}" aria-label="${label(key)}" title="${label(key)}">${icon(symbol)}</button>`
const people=()=>data.directors.filter(d=>d.title.en.trim())
const boardLink=(active=false)=>people().length?link('about/board',label('board'),active?'chosen':''):''
function children(key){
  if(key==='products')return data.categories.map(c=>link('products/'+c.id,picture(c.image)+tr(c.title))).join('')
  if(!Array.isArray(data[key]))return ''
  return data[key].map(row=>link(key+'/'+row.id,tr(row.title))).join('')+(key==='about'?boardLink()+link('contact',nav('contact')):'')
}
function header(page){
  const a=data.identity
  return `<header><div class="wrap bar">
    ${link('home',picture(a.logo)+picture(a.headerImage,tr(a.name)),'brand')}
    <nav id="menu">${['home','products','responsibility','news','about','services','contact'].map(key=>{
      const links=children(key)
      return `<div class="nav-item ${key===page?'current':''} ${key==='products'?'products':''}">
        ${link(key,nav(key)+(links?icon('down'):''))}
        ${links?`<div class="drop">${links}</div>`:''}</div>`
    }).join('')}</nav>
    <div class="languages">${icon('globe')}${Object.entries(langs).map(([key,title])=>`<button lang="${key}" data-lang="${key}" aria-pressed="${key===lang}">${title}</button>`).join('')}</div>
    ${action('menu')}</div></header>`
}
function hero(){
  const item=data.slides[slide]
  if(!item)return ''
  const multiple=data.slides.length>1
  const caption=item.image?'':`<div class="caption"><h1>${tr(item.title)}</h1>
    ${item.subtitle.en?`<p>${tr(item.subtitle)}</p>`:''}
    <span>${label('more').replace(/\+$/,'')} ${icon('next')}</span></div>`
  const dots=data.slides.map((s,i)=>`<button data-slide="${i}" title="${tr(s.title)}"
    aria-label="${label('banner')} ${i+1} · ${tr(s.title)}" aria-pressed="${slide===i}"></button>`).join('')
  const layout=item.image?'artwork':esc(item.layout)
  const withArt=data.slides.some(s=>s.image)?' with-art':''
  return `<section class="hero ${layout}${withArt}" aria-label="${tr(item.title)}">
    ${link('products',picture(item.image||item.fallback,item.image?tr(item.title):'')+caption,'banner')}
    ${multiple?action('previous')+action('next'):''}
    <div class="dots"><div class="dot-list">${dots}</div>${multiple?action(paused?'play':'pause'):''}</div></section>`
}
function centerDot(){
  const active=document.querySelector('.dot-list [aria-pressed=true]')
  if(active){
    const row=active.parentElement
    row.scrollLeft=active.offsetLeft-(row.clientWidth-active.clientWidth)/2
  }
}
function home(){
  const h=data.home
  return hero()+`<div class="wrap columns">${['about','news','responsibility'].map(key=>{
    const about=key==='about'
    return `<section><h2>${about?tr(h.title):nav(key)} ${link(key,label('more'))}</h2>
      <div class="summary">${about?`<p>${tr(h.intro)}</p>`:data[key].slice(0,4).map(row=>
        link(key+'/'+row.id,`<span>${tr(row.title)}</span>${date(row.date)}`)).join('')}</div>
      ${link(key,picture(h[about?'profileImage':key+'Image'],nav(key)),'thumb')}</section>`
  }).join('')}</div>`
}
function footer(){
  const c=data.contact
  return `<aside class="tools">
    <a href="#contact" title="${nav('contact')}" aria-label="${nav('contact')}">${icon('phone')}</a>
    <a href="mailto:${esc(c.email)}" aria-label="${label('email')}" title="${esc(c.email)}">${icon('mail')}</a>
    ${c.qr?`<button data-act="qr" aria-label="${label('qr')}">${icon('qr')}${picture(c.qr)}</button>`:''}
    ${action('top')}</aside>
    <footer><div class="wrap foot">
      <section><h3>${nav('about')}</h3>${children('about')}<a href="https://sen.com.bd/" rel="noopener" target="_blank">${label('link')} ↗</a></section>
      <section><h3>${nav('responsibility')}</h3>${children('responsibility')}</section>
      <section><h3>${nav('news')}</h3>${children('news')}</section>
      <section><h3>${tr(data.identity.name)}</h3><p class="postal-address">${address()}</p>
        <p>${label('contactPerson')} · ${tr(c.person)}</p>
        <a href="mailto:${esc(c.email)}">${esc(c.email)}</a><a href="tel:${esc(c.phone.replace(/[^\d+]/g,''))}">${tr(c.phoneLabel)} · ${esc(c.phone)}</a>
        ${c.qr?picture(c.qr,label('qr')):''}</section>
    </div><div class="copyright"><div class="wrap"><span>© ${new Date().getFullYear()} ${tr(data.identity.name)} &nbsp; · &nbsp; ${tr(data.identity.footer)}</span>
    <a href="/waqia/assets/CREDITS.txt" target="_blank" rel="noopener">${label('credits')}</a></div></div></footer>`
}
function productCards(category){
  const items=data.products.filter(p=>(!category||category===p.category) && p.title[lang].toLowerCase().includes(query.trim().toLowerCase()))
  return items.length?items.map(p=>link('products/'+p.id,picture(p.image)+`<strong>${tr(p.title)}</strong>`)).join(''):`<p>${label('empty')}</p>`
}
function address(){
  const c=data.contact
  const zip=lang==='bn'?c.postalCode.replace(/\d/g,n=>'০১২৩৪৫৬৭৮৯'[n]):esc(c.postalCode)
  return tr(c.address)+'<br>'+label('postalLabel')+' '+zip
}
function companyHeading(){
  const {name,logo}=data.identity
  return `<div class="company-heading">${picture(logo)}
    <div><h2>${tr(name)}</h2><div lang="${lang==='zh'?'en':'zh-Hans'}">${esc(lang==='zh'?name.en:name.zh)}</div></div>
    </div>`
}
function companyFacts(full){
  const c=data.contact
  const field=(key,info)=>`<div><dt>${key}</dt><dd>${info}</dd></div>`
  return `<dl class="company-facts">
    ${field(label('licenseLabel'),`<bdi class="license">${esc(c.license)}</bdi>`)}
    ${full?field(label('contactPerson'),tr(c.person))+
      field(tr(c.phoneLabel),`<a href="tel:${esc(c.phone.replace(/[^\d+]/g,''))}">${esc(c.phone)}</a>`)+
      field(label('email'),`<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`):''}
    ${field(label('office'),`<address class="postal-address">${address()}</address>`)}
  </dl>`
}
function board(){
  return `<article class="directors"><h2>${label('board')}</h2>
    <p>${tr(data.identity.name)}</p>
    <div class="people">${people().map(d=>{
      const name=tr(d.title)
      const other=lang==='zh'?esc(d.title.en):esc(d.title.zh)
      const initials=esc(d.title.en.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase())
      return `<section class="director">${d.image?picture(d.image,name):`<span aria-hidden="true">${initials}</span>`}
        <h3>${name}</h3><div lang="${lang==='zh'?'en':'zh-Hans'}">${other}</div><div class="role">${tr(d.role)}</div></section>`
    }).join('')}</div>
    <section class="license-view" id="license">
      <h3>${label('licenseTitle')}</h3>
      <p>${label('licenseLabel')} · <bdi class="license">${esc(data.contact.license)}</bdi></p>
      <figure>
        <img src="${esc(data.identity.licenseImage)}" draggable="false" alt="${label('licenseTitle')} · ${tr(data.identity.name)}" aria-describedby="license-note">
        <figcaption id="license-note">${label('licenseNotice')}</figcaption>
      </figure>
    </section>
    ${link('contact',nav('contact'),'cta')}</article>`
}
function contact(){
  const c=data.contact,product=data.products.find(p=>p.id===route()[1])
  return `<div class="contact"><section>${companyHeading()}${companyFacts(true)}
    ${picture(c.image,nav('contact'))}</section>
    <form id="enquiry"><h2>${label('writeUs')}</h2><p>${tr(c.body)}</p><label>${label('sender')}<input name="sender" required maxlength="120" autocomplete="name"></label>
    <label>${label('email')}<input name="email" type="email" maxlength="200" required autocomplete="email"></label>
    <label>${label('message')}<textarea name="message" rows="6" required maxlength="1300">${product?tr(product.title):''}</textarea></label>
    <button class="cta">${label('compose')}</button><button name="download" class="plain">${label('download')}</button></form></div>`
}

function inner(key,id){
  const isProducts=key==='products'
  const category=isProducts && data.categories.find(c=>c.id===id)
  const list=data[key]
  const isBoard=key==='about'&&id==='board'&&people().length>0
  const item=!isBoard&&Array.isArray(list) && (list.find(p=>p.id===id)||(['services','about'].includes(key)&&list[0]))
  const title=isBoard?label('board'):tr(item?.title||category?.title)
  const selected=isBoard?'board':category?.id||item?.category||item?.id
  const sides=isProducts?data.categories:list
  let body=''
  if(key==='contact')body=contact()
  else {
    const side=`<aside class="side"><h2>${nav(key)}</h2>
      ${isProducts?link('products',label('all'),!selected?'chosen':''):''}
      ${sides.map(s=>link(key+'/'+s.id,tr(s.title),s.id===selected?'chosen':'')).join('')}
      ${key==='about'?boardLink(isBoard)+link('contact',nav('contact')):''}</aside>`
    const profile=key==='about'&&item===list[0]
    const main=isBoard?board():profile?`<article class="profile">
      ${companyHeading()}<p>${tr(item.body)}</p>
      ${companyFacts(false)}
      <div class="profile-links">${boardLink()}${link('contact',nav('contact'),'cta')}</div>
      ${picture(item.image,title)}</article>`:item?`<article><h2>${title}</h2>${item.date?date(item.date):''}
      ${picture(item.image,title)}<p>${tr(item.body)}</p>
      ${link('contact'+(isProducts?'/'+item.id:''),isProducts?label('enquire'):nav('contact'),'cta')}</article>`:
      isProducts?`<div class="cards">${productCards(category?.id)}</div>`:
      `<div class="posts">${list.map(row=>link(key+'/'+row.id,`${picture(row.image)}<div><h3>${tr(row.title)}</h3>${date(row.date)}<p>${tr(row.body)}</p></div>`)).join('')}</div>`
    body=`<div class="inside ${isProducts?'catalogue':''}">${side}${main}</div>`
  }
  return `<div class="page-title">${picture(isProducts?data.home.productBanner:data.home.pageBanner)}
    <h1 class="wrap">${nav(key)}</h1></div>
    <div class="trail"><div class="wrap"><div>${link('home',nav('home'))} / ${link(key,nav(key))} ${title?' / '+title:''}</div>
    ${isProducts&&!item?`<label>${icon('search')}<input type="search" id="search" value="${esc(query)}" aria-label="${label('search')}" placeholder="${label('search')}"></label>`:''}</div></div><div class="wrap content">${body}</div>`
}
function render(){
  if(!data)return
  const [key,id,section]=route()
  const page=Object.hasOwn(data.nav,key)?key:'home'
  document.documentElement.lang=lang==='zh'?'zh-Hans':lang
  document.title=(page==='home'?'':data.nav[page][lang]+' | ')+data.identity.name[lang]
  document.querySelector('link[rel=icon]').href=data.identity.logo
  site.innerHTML=header(page)+'<main>'+(page==='home'?home():inner(page,id))+'</main>'+footer()
  centerDot()
  site.setAttribute('aria-busy','false')
  restart()
  if(key==='about'&&id==='board'&&section==='license'){
    requestAnimationFrame(()=>document.querySelector('.license-view')?.scrollIntoView({block:'start'}))
  }
}
function restart(){
  clearInterval(timer)
  if(!paused && !draftMode && document.querySelector('.hero') && data.slides.length>1){
    timer=setInterval(()=>{
      if(!document.hidden&&!document.querySelector('.hero :focus-visible:not([data-act="pause"])'))move(slide+1)
    },Number(data.home.interval)*1000)
  }
}
function move(to){
  const old=document.querySelector('.hero')
  if(!old)return
  const button=document.activeElement?.dataset.act
  slide=(to+data.slides.length)%data.slides.length
  const wasDot=document.activeElement?.hasAttribute('data-slide')
  old.outerHTML=hero()
  centerDot()
  if(wasDot)document.querySelector('.dot-list [aria-pressed=true]')?.focus({preventScroll:true})
  if(button)document.querySelector('.hero [data-act="'+button+'"]')?.focus({preventScroll:true})
  restart()
}
let startX
site.addEventListener('contextmenu',event=>{
  if(event.target.closest('.license-view figure'))event.preventDefault()
})
site.addEventListener('touchstart',e=>{startX=e.target.closest('.hero')&&!e.target.closest('.dots')?e.touches[0].clientX:null},{passive:true})
site.addEventListener('touchend',e=>{
  const offset=e.changedTouches[0].clientX-startX
  if(startX!=null && Math.abs(offset)>60)move(slide+(offset<0?1:-1))
  startX=null
},{passive:true})
site.addEventListener('click',ev=>{
  const target=ev.target.closest('a,button')
  if(!target)return
  const {lang:choice,act,slide:idx}=target.dataset
  if(choice){
    const form=document.querySelector('#enquiry')
    const values=form&&new FormData(form)
    const defaultMessage=data.products.find(p=>p.id===route()[1])?.title[lang]
    if(values && values.get('message')===defaultMessage)values.delete('message')
    lang=choice
    query=''
    render()
    if(values)for(const [k,v] of values)document.querySelector('#enquiry').elements.namedItem(k).value=v
  }else if(idx!==undefined)move(Number(idx))
  else if(act==='top')window.scrollTo({top:0,behavior:'smooth'})
  else if(act==='next'||act==='previous')move(slide+(act==='next'?1:-1))
  else if(act==='pause'||act==='play'){paused=!paused;move(slide)}
  else if(act==='qr')target.classList.toggle('open')
  else if(act==='menu'){
    const open=document.querySelector('#menu').classList.toggle('open')
    target.setAttribute('aria-expanded',String(open))
    target.innerHTML=icon(open?'close':'menu')
  }else if(target.hash===location.hash&&target.hash){render();scrollTo(0,0)}
})
site.addEventListener('input',e=>{
  if(e.target.id!=='search')return
  query=e.target.value
  document.querySelector('.cards').innerHTML=productCards(data.categories.find(c=>c.id===route()[1])?.id)
})
site.addEventListener('submit',ev=>{
  ev.preventDefault()
  const f=new FormData(ev.target)
  const body=[f.get('sender'),f.get('email'),'',f.get('message')].join('\n')
  if(ev.submitter?.name==='download'){
    const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}))
    const anchor=document.createElement('a')
    anchor.href=url
    anchor.download='Waqia-enquiry.txt'
    anchor.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }else location.href='mailto:'+data.contact.email+'?subject='+encodeURIComponent(data.labels.message[lang])+'&body='+encodeURIComponent(body)
})
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    document.querySelector('.tools .open')?.classList.remove('open')
    if(document.querySelector('#menu.open'))document.querySelector('[data-act=menu]').click()
    document.activeElement.blur()
  }
  if(e.target.closest('.hero') && ['ArrowLeft','ArrowRight'].includes(e.key))move(slide+(e.key==='ArrowLeft'?-1:1))
})
window.addEventListener('scroll',()=>document.querySelector('header')?.classList.toggle('small',scrollY>120),{passive:true})
window.addEventListener('hashchange',()=>{query='';render();scrollTo(0,0)})
if(draftMode){
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='waqia-preview')return
    data=event.data.draft
    lang=event.data.lang
    slide=event.data.index||0
    render()
  })
  window.parent.postMessage('waqia-ready',location.origin)
}else{
  try{
    const response=await fetch('/api/waqia',{cache:'no-store',credentials:'omit'})
    if(!response.ok)throw Error()
    data=await response.json()
    render()
  }catch{site.innerHTML='<p class="wrap">Website unavailable · 网站暂时无法访问 · সাইটটি আপাতত খোলা যাচ্ছে না। <a href="/">Retry · 重试 · আবার চেষ্টা করুন</a></p>'}
}
