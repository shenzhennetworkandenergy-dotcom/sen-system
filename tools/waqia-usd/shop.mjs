import {banner,carousel} from "./showcase.mjs";
const $=s=>document.querySelector(s);
const main=$("#main"), mast=$("#mast"), panel=$("#panel");
async function loadStore(){
  try{
    const response=await fetch("/catalog.json",{cache:"no-store",signal:AbortSignal.timeout(15000)});
    if(response.ok){
      const data=await response.json();
      if(Array.isArray(data.items)&&data.articles&&data.contact)return data;
    }
  }catch{/* Keep the recovery link available when the network is interrupted. */}
  main.innerHTML='<section class="wrap prose"><h1>Shenzhen Waqia</h1><p>Products are temporarily unavailable. Please try again in a moment.</p><a href="/" class="pill black">Try again</a></section>';
  return null;
}
const store=loadStore();
const esc=value=>String(value??"").replace(/[<>&"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let revision="";
async function publication(){
  const response=await fetch("/api/waqia-usd",{cache:"no-store",signal:AbortSignal.timeout(10000),
    headers:revision?{"If-None-Match":revision}:{}});
  if(response.status===304)return null;
  if(!response.ok)throw Error("Category publication unavailable");
  const {list}=await response.json();
  if(!Array.isArray(list)||!list.every(c=>/^[a-z0-9][a-z0-9_-]*$/i.test(c.slug)&&typeof c.name==="string"))throw Error("Invalid category");
  revision=response.headers.get("etag")||"";
  return list;
}
const [catalogData,firstPublication]=await Promise.all([store,publication().catch(()=>null)]);
if(catalogData)openShop(catalogData);
function openShop({items,articles,contact,reviewPrices}){
let central=firstPublication??[];
const dictionary=()=>Object.fromEntries([...central.map(c=>[c.slug,c.name]),...(items.some(i=>i.cat==="others")&&!central.some(c=>c.slug==="others")?[["others","Other Products"]]:[])]);
let groups=dictionary();
const icons={
  search:'<circle cx="10.6" cy="10.6" r="7.7"/><path d="m16.5 16.5 5.2 5.2"/>',
  globe:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20"/>',
  menu:'<path d="M2 5h20M2 12h20M2 19h20"/>',
  close:'<path d="M4 4l16 16M4 20 20 4"/>',
  up:'<path d="M12 21V3M3 12l9-9 9 9"/>',
  next:'<path d="m8 4 8 8-8 8"/>',prev:'<path d="m16 4-8 8 8 8"/>',
  pause:'<path d="M8 4v16M16 4v16" stroke-width="3.6"/>',
  play:'<path d="M6 3l14 9-14 9z" fill="currentColor" stroke="none"/>',
  sheet:'<path d="M5 2h10l4 4v16H5zm9 0v5h5M8 11h8M8 15h8"/>',
  photo:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M3 18l6-6 5 5 3-3 5 5"/><circle cx="16" cy="9" r="1"/>'
};
const icon=name=>`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true">${icons[name]}</svg>`;
const productMap=new Map(items.map(p=>[p.id,p]));
const money=cents=>"US$"+(cents/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const priceKey="waqia-usd-prices-v1", draftKey="waqia-usd-draft-v1";
function stored(key,max){
  try{
    const values=JSON.parse(localStorage.getItem(key)||"{}");
    return Object.fromEntries(Object.entries(values).filter(([id,n])=>productMap.has(id)&&Number.isSafeInteger(n)&&n>0&&n<=max));
  }catch{return {}}
}
// Only the isolated price-sheet review can read browser-entered prices.
const priceTable=()=>reviewPrices===true?stored(priceKey,9999999999):
  Object.fromEntries(items.filter(p=>Number.isSafeInteger(p.usdCents)&&p.usdCents>0&&p.usdCents<=9999999999)
    .map(p=>[p.id,p.usdCents]));
let prices=priceTable(),draft=stored(draftKey,9999);
const cents=id=>Number.isSafeInteger(prices[id])&&prices[id]>0?prices[id]:0;
const price=id=>cents(id)?money(cents(id)):"Request USD price";
const cats=()=>Object.entries(groups);
const linkList=links=>links.map(([url,title])=>`<a href="#${url}">${esc(title)}</a>`).join("");
const categories=()=>linkList(cats().map(([k,v])=>["products/"+k,v]));
const guides=group=>linkList(articles[group].map((a,i)=>[group+"/"+i,a.title]));
const support=()=>linkList([["quote","Request a quote"],["contact","Contact us"],["news/2","Quotation guide"]]);
const navs={
  Products:()=>`<a class="all" href="#products">All products ${icon("next")}</a>${categories()}`,
  Support:support,Solutions:()=>guides("services"),"Tech Blog":()=>guides("news"),"Sourcing":()=>guides("responsibility"),
  "About Us":()=>guides("about")+`<a href="#contact">Contact us</a>`
};
const nav=(name,i)=>`<div class="navunit"><button data-menu="${i}" aria-expanded="false" aria-controls="menu${i}">${name}</button><div id="menu${i}" class="dropdown" hidden><div class="bar"><strong>${name}</strong><div class="columns">${navs[name]()}</div></div></div></div>`;
mast.querySelector(".bar").insertAdjacentHTML("beforeend",`<nav>${Object.keys(navs).map(nav).join("")}</nav><button class="open-search" aria-label="Search products">${icon("search")}</button><button class="region">${icon("globe")} USD</button><a class="quote" aria-label="Quotation list" href="#quote">${icon("sheet")}<span></span></a><button aria-label="Open menu" class="hamburger">${icon("menu")}</button>`);
function badge(){
  const n=Object.keys(draft).filter(k=>productMap.has(k)).length;
  $(".quote span").textContent=n||"";
}
badge();
function closeNav(){
  mast.querySelectorAll(".dropdown").forEach(el=>el.hidden=true);
  mast.querySelectorAll("[data-menu]").forEach(el=>el.setAttribute("aria-expanded","false"));
}
function openNav(el){
  closeNav();el.setAttribute("aria-expanded","true");
  document.getElementById(el.getAttribute("aria-controls")).hidden=false;
}
mast.querySelectorAll("[data-menu]").forEach(el=>{
  el.addEventListener("mouseenter",()=>{if(matchMedia("(hover:hover)").matches)openNav(el)});
  el.onclick=()=>{
    if(el.textContent==="Products"&&el.getAttribute("aria-expanded")==="true"&&matchMedia("(hover:hover)").matches&&!el.matches(":focus-visible")){
      closeNav();location.hash="products";
    }else if(el.getAttribute("aria-expanded")==="true"&&el.matches(":focus-visible"))closeNav();
    else openNav(el);
  };
});
mast.onmouseleave=closeNav;
mast.addEventListener("focusout",e=>{if(!mast.contains(e.relatedTarget))closeNav()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeNav()});
$(".up").innerHTML=icon("up");
$(".up").onclick=()=>window.scrollTo({top:0,behavior:reduce()?"instant":"smooth"});
window.addEventListener("scroll",()=>{$(".up").hidden=scrollY<400},{passive:true});
$("#end").innerHTML=`<div class="wrap footgrid">
<div><h3>Products</h3>${categories()}</div><div><h3>Solutions</h3>${guides("services")}<h3>Support</h3>${support()}</div>
<div><h3>Tech Blog</h3>${guides("news")}</div><div><h3>About Waqia</h3>${guides("about")}<a href="#contact">Contact us</a><a href="https://www.sen.com.bd/" target="_blank" rel="noopener">SEN head office ↗</a><a href="#credits">Image credits</a></div>
</div><div class="footer-band"><div class="wrap legal">
  <a href="#home" class="brand" aria-label="Waqia home"><img src="/media/waqia-on-black.svg?v=2" width="640" height="118" alt="WAQIA"></a>
  <span>© Shenzhen Waqia Trading Limited Company</span>
  <span>${icon("globe")} English &nbsp; / &nbsp; USD</span>
</div></div>`;
function popup(title,body) {
  closeNav();
  panel.innerHTML=`<div class="dialogtop"><h2 id="panel-title">${title}</h2><button aria-label="Close">${icon("close")}</button></div>${body}`;
  panel.querySelector("button").onclick=()=>panel.close();
  panel.showModal();
}
panel.onclick=e=>{if(e.target===panel){
  const rect=panel.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)panel.close();
}};
$(".hamburger").onclick=()=>popup("WAQIA",Object.entries(navs).map(([name,fn])=>`<details><summary>${name}</summary>${fn()}</details>`).join(""));
$(".region").onclick=()=>popup("Global",`<p>Shenzhen Waqia Trading Limited Company</p><p>English &nbsp; / &nbsp; USD (US dollars)</p><a class="textlink" href="#contact">Shenzhen office</a>`);
const searchBox=()=>`<form class="searchbox" role="search">${icon("search")}<input aria-label="Find a product" name="query" autocomplete="off" placeholder="Search by product, brand or model" maxlength="100"><button aria-label="Submit search">${icon("next")}</button></form>`;
const suggestions=()=>`<div class="tags">${["Dell","Cisco","ABB","Siemens","Intel"].map(q=>`<a href="#search/${q}">${q}</a>`).join("")}</div>`;
$(".open-search").onclick=()=>{
  popup("Search products",searchBox()+`<div class="hits">${suggestions()}</div>`);
  const input=panel.querySelector("input");
  input.focus();
  input.oninput=()=>{
    const list=matchItems(input.value).slice(0,5);
    $(".hits").innerHTML=input.value?list.map(p=>`<a href="#product/${p.id}">${esc(p.name)}</a>`).join("")||"<p>No matching products. Try a model number.</p>":suggestions();
  };
};
document.addEventListener("submit",e=>{
  if(e.target.matches(".searchbox")){
    e.preventDefault();panel.close();
    const q=e.target.query.value.trim();location.hash=q?"search/"+encodeURIComponent(q):"products";
  }
});
document.addEventListener("click",e=>{
  const link=e.target.closest("a");
  if(!link)return;
  if(link.classList.contains("skip")){e.preventDefault();main.focus();return}
  closeNav();panel.close();
  if(link.hash===location.hash&&link.hash!=="#main")window.scrollTo(0,0);
});

const placeholder=p=>`<span class="missing">${icon("photo")}<b>${esc(p.brand||"WAQIA")}</b><small>Request a product photo</small></span>`;
function photo(p,eager=false){
  return p.image?`<img src="${esc(p.image)}" alt="${esc(p.short)}" loading="${eager?"eager":"lazy"}" decoding="async" data-product="${esc(p.id)}">`:placeholder(p);
}
document.addEventListener("error",e=>{
  const img=e.target;
  if(!(img instanceof HTMLImageElement)||!img.dataset.product)return;
  const item=productMap.get(img.dataset.product);
  if(!item)return;
  item.image="";
  const button=img.closest("button");
  if(button)button.disabled=true;
  img.outerHTML=placeholder(item);
},true);
function cards(list,featured=false){
  return list.map((p,i)=>`<a class="item" href="#product/${p.id}" title="${esc(p.name)}">
    <div class="picture">${photo(p,featured&&i<4)}</div><div class="shade">
    <h3>${esc(p.short)}</h3><p>${esc(p.summary)}</p>
    <span class="amount ${cents(p.id)?"priced":""}" data-price="${p.id}">${price(p.id)}</span></div></a>`).join("");
}
const reduce=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
let cleanup=()=>{};
function installSlider(start=location.hash.split("/")[1],paused=false){
  cleanup();
  cleanup=carousel($(".banner"),central,{esc,icon,popup,reduced:reduce,start,paused});
}
function home(){
  main.innerHTML=`${banner(central,esc,icon)}
  <section class="wrap featured"><div class="section-title"><h2>Featured Products</h2><a href="#products">View all products ${icon("next")}</a></div><div class="grid">${cards(items.slice(0,8),true)}</div></section>
  <section class="wrap explore"><h2>Explore Waqia</h2>
    <div class="stories">${[["networking","Networking","Choosing a Wi-Fi router","news/0"],["components","Industrial components","Supplier documents","responsibility/1"],["power","Sourcing","Packaging and transport","responsibility/2"]].map(([art,label,title,url])=>`<a href="#${url}" class="story ${art}"><span>${label}</span><h3>${title}</h3><span class="pill">Learn more</span></a>`).join("")}</div>
  </section><section class="office"><div class="wrap"><h2>Our Shenzhen office</h2><a href="#contact" class="pill">Contact us</a></div></section>
  <section class="find wrap"><h2>Looking for something else?</h2>${searchBox()}${suggestions()}</section>`;
  installSlider();
}
const normalize=x=>x.toLowerCase().replace(/[^a-z0-9]/g,"");
const makeSearch=()=>items.map(p=>[p,normalize([p.name,p.brand,p.id,p.desc,groups[p.cat]].join(" "))]);
let searchable=makeSearch();
function matchItems(query,cat=""){
  const words=query.split(/\s+/).map(normalize).filter(Boolean);
  if(!words.length&&query.trim())return [];
  return searchable.filter(([p,key])=>(!cat||cat===p.cat)&&words.every(w=>key.includes(w))).map(([p])=>p);
}
const crumbs=(name,href="home")=>`<a class="back" href="#${href}">← ${esc(name)}</a>`;
function listing(query="",cat=""){
  const list=matchItems(query,cat);
  main.innerHTML=`<div class="wrap catalogue">${crumbs("Home")}
    <div class="tools"><h1>${esc(groups[cat]||"Products")}</h1>${searchBox()}</div>
    <div class="filters"><label>Category <select aria-label="Product category"><option value="">All products</option>${cats().map(([key,name])=>`<option value="${esc(key)}" ${key===cat?"selected":""}>${esc(name)}</option>`).join("")}</select></label>
    <span>${list.length} ${list.length===1?"product":"products"}${query?` for “${esc(query)}”`:""}</span></div>
    <div class="grid"></div>
    ${!list.length?'<div class="empty"><h2>No products found</h2><p>Check the model number or try a different category.</p><a href="#products" class="pill black">Show all products</a></div>':""}
    <button class="pill border more">Show more products</button></div>`;
  $(".tools input").value=query;
  const select=$(".filters select");
  select.onchange=()=>location.hash=query?"search/"+encodeURIComponent(query)+"/"+select.value:"products/"+select.value;
  $(".tools form").onsubmit=e=>{
    e.preventDefault();e.stopPropagation();
    const text=$(".tools input").value.trim();
    location.hash=text?"search/"+encodeURIComponent(text)+"/"+select.value:"products/"+select.value;
  };
  const grid=$(".grid"),more=$(".more");
  let count=0;
  function add(){
    grid.insertAdjacentHTML("beforeend",cards(list.slice(count,count+24)));
    count+=24;more.hidden=count>=list.length;
  }
  more.onclick=add;add();
  while(count<list.length&&count<(history.state?.loaded||0))add();
}
function productSections(p,data){
  const facts=[...data.information];
  if(groups[p.cat])facts.push(["Category",groups[p.cat]]);
  const specs=data.specifications.map(([label,value])=>
    `<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`).join("");
  // Only overview contains HTML, restricted to formatting tags by productDetails().
  return `<div class="product-copy">
    ${data.overview?`<h2>Product overview</h2><div class="product-overview">${data.overview}</div>`:""}
    ${specs?`<h2>Technical specifications</h2><table><tbody>${specs}</tbody></table>`:""}
    </div>
    ${facts.length?`<aside class="product-info"><h2>Product information</h2>
      <dl>${facts.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>
    </aside>`:""}`;
}
async function loadDetails(p,container,signal){
  container.setAttribute("aria-busy","true");
  container.innerHTML='<p role="status">Loading product details…</p>';
  try{
    const response=await fetch("/catalog.json?product="+encodeURIComponent(p.id),{
      cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])
    });
    if(!response.ok)throw Error("Product unavailable");
    const data=await response.json();
    if(signal.aborted)return;
    if(data.id!==p.id)throw Error("Product mismatch");
    container.innerHTML=productSections(p,data);
    if(!container.textContent.trim()){
      container.innerHTML='<p>Additional details are not available for this product.</p>';
    }
  }catch{
    if(signal.aborted)return;
    container.innerHTML='<p role="status">Product details could not be loaded. <button type="button" class="textlink">Try again</button></p>';
    container.querySelector("button").onclick=()=>loadDetails(p,container,signal);
  }finally{
    container.removeAttribute("aria-busy");
  }
}
function detail(p){
  main.innerHTML=`<article class="wrap detail">${crumbs(groups[p.cat]||"All products","products/"+p.cat)}
    <div class="view"><button class="view-photo" aria-label="Enlarge product photo" ${p.image?"":"disabled"}>${photo(p)}</button>
    <div><span class="maker">${esc(p.brand)}</span><h1>${esc(p.name)}</h1><p>${esc(p.desc)}</p>
    <strong data-price="${p.id}">${price(p.id)}</strong>
    <form id="request"><label>Quantity <input name="qty" type="number" step="1" min="1" max="9999" value="${draft[p.id]||1}" required></label>
    <button class="pill black">${draft[p.id]?"Update quotation":"Add to quotation"}</button></form>
    <button class="details-link" aria-controls="product-details">View product details <span aria-hidden="true">↓</span></button></div></div>
    <section id="product-details" class="product-details" tabindex="-1" aria-label="Product details"></section>
    <section class="related"><h2>Related Products</h2><div class="grid">${cards(items.filter(x=>x.cat===p.cat&&x.id!==p.id).slice(0,4))}</div></section></article>`;
  const container=$("#product-details"),request=new AbortController();
  cleanup=()=>request.abort();
  $(".details-link").onclick=()=>{
    container.focus({preventScroll:true});
    container.scrollIntoView({block:"start"});
  };
  loadDetails(p,container,request.signal);
  if(!$(".related .grid").children.length)$(".related").hidden=true;
  $(".view-photo").onclick=()=>popup(esc(p.short),`<div class="zoom">${photo(p)}</div>`);
  $("#request").onsubmit=e=>{
    e.preventDefault();
    draft[p.id]=Number(e.target.qty.value);
    persist();location.hash="quote";
  };
}
function persist(){
  try{localStorage.setItem(draftKey,JSON.stringify(draft))}
  catch{$("#notice").textContent="This quotation will only be available while this page is open."}
  badge();
}
function quote(){
  const list=Object.keys(draft).map(k=>productMap.get(k)).filter(Boolean);
  main.innerHTML=`<section class="wrap draft">${crumbs("Continue browsing","products")}<h1>USD quotation request</h1>
  ${list.length?`<p>Print or save your request and email it to <a class="textlink" href="mailto:${esc(contact.email)}?subject=USD%20quotation%20request">${esc(contact.email)}</a> for a USD quote. No payment is taken here.</p>
  <div class="lines">${list.map(p=>`<div class="line" data-id="${p.id}"><a href="#product/${p.id}">${esc(p.name)}</a>
  <label>Qty <input aria-label="${esc(p.short)} quantity" type="number" min="1" max="9999" required step="1" value="${draft[p.id]}"></label>
  <span>${cents(p.id)?money(cents(p.id)*draft[p.id]):"Price requested"}</span><button aria-label="Remove ${esc(p.short)}">${icon("close")}</button></div>`).join("")}</div>
  <p><b>${list.every(p=>cents(p.id))?"Subtotal "+money(list.reduce((s,p)=>s+cents(p.id)*draft[p.id],0)):"Total pending USD quotation"}</b></p>
  <form id="print"><label>Company or name <input required maxlength="95" autocomplete="off" name="client"></label><label>Country <input required maxlength="65" autocomplete="off" name="country"></label>
  <button class="pill black">Print or save PDF</button></form><p id="print-details"></p>`:`<p>Your quotation list is empty.</p><a class="pill black" href="#products">Explore products</a>`}</section>`;
  if(!list.length)return;
  const form=$("#print");
  function redraw(){
    const vals=[form.client.value,form.country.value];
    quote();if($("#print")){ $("#print").client.value=vals[0];$("#print").country.value=vals[1] }
  }
  document.querySelectorAll(".line").forEach(row=>{
    const id=row.dataset.id,input=row.querySelector("input");
    row.querySelector("button").onclick=()=>{delete draft[id];persist();redraw()};
    input.onchange=()=>{
      if(!input.checkValidity()){input.value=draft[id];return}
      draft[id]=Number(input.value);persist();redraw();
    };
  });
  form.onsubmit=e=>{e.preventDefault();$("#print-details").textContent=`${contact.email}  ·  ${form.client.value}  ·  ${form.country.value}`;window.print()};
}
function prose(title,body){
  main.innerHTML=`<article class="wrap prose">${crumbs("Home")}<h1>${esc(title)}</h1>${body}</article>`;
}
const pages={
  contact(){prose("Contact us",`<h2>Shenzhen Waqia Trading Limited Company</h2><p>${esc(contact.address)}</p><p><a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a><br><a href="tel:${esc(contact.phone.replace(/\s/g,""))}">${esc(contact.phone)}</a></p><a class="pill black" href="#products">Find products</a>`)},
  credits(){prose("Image credits",`<p>The panorama of Futian Shenzhen by Charlie fong. The photograph has been resized, converted to WebP and displayed with cropping and overlays.</p><a class="textlink" href="https://commons.wikimedia.org/wiki/File:The_panorama_of_Futian_Shenzhen.jpg">Original photograph</a> · <a class="textlink" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · <a class="textlink" href="/media/shenzhen.webp">WebP version</a><p>Product photography and category imagery from the SEN catalogue.</p>`)},
  quote,home
};
function route(){
  closeNav();panel.close();cleanup();cleanup=()=>{};
  const [key,arg="",filter=""]=location.hash.slice(1).split("/");
  if(key==="product"&&productMap.has(arg))detail(productMap.get(arg));
  else if(key==="products")listing("",Object.hasOwn(groups,arg)?arg:"");
  else if(key==="search"){
    let q;try{q=decodeURIComponent(arg)}catch{q=arg}
    listing(q,Object.hasOwn(groups,filter)?filter:"");
  }
  else if(Object.hasOwn(articles,key)&&/^\d+$/.test(arg)&&articles[key][arg]){
    const a=articles[key][arg];
    prose(a.title,`<p>${esc(a.body)}</p><a href="#contact" class="pill black">Contact us</a>`);
  }
  else if(Object.hasOwn(pages,key))pages[key]();
  else home();
  document.title=($("main h1")?.textContent||"Products")+" | Shenzhen Waqia";
  if(key==="home"||key==="featured"||!key)document.title="Shenzhen Waqia | Products and Solutions";
  main.focus({preventScroll:true});
  if(key==="featured")window.scrollTo(0,$(".featured").offsetTop-mast.offsetHeight);
  else window.scrollTo(0,history.state?.place||0);
}
document.addEventListener("click",e=>{
  if(e.target.closest(".catalogue .item"))history.replaceState({loaded:document.querySelectorAll(".grid .item").length,place:scrollY},"");
});
window.addEventListener("storage",e=>{
  if(e.key===priceKey||e.key===draftKey){
    prices=priceTable();draft=stored(draftKey,9999);
    badge();
    if(location.hash==="#quote")quote();
    else document.querySelectorAll("[data-price]").forEach(el=>{el.textContent=price(el.dataset.price);el.classList.toggle("priced",!!cents(el.dataset.price))});
  }
});
history.scrollRestoration="manual";
window.addEventListener("hashchange",route);route();

let checking=false;
async function updateCategories(){
  if(document.hidden||checking)return;
  checking=true;
  const next=await publication().catch(()=>null);
  checking=false;
  if(!next||JSON.stringify(next)===JSON.stringify(central))return;
  const sameOrder=next.length===central.length&&next.every((row,i)=>row.id===central[i].id);
  central=next;groups=dictionary();searchable=makeSearch();
  const menu=document.querySelector("#menu0 .columns");
  menu.innerHTML=navs.Products();
  document.querySelector(".footgrid>div").innerHTML="<h3>Products</h3>"+categories();
  if($(".featured")){
    const current=$(".banner");
    const active=sameOrder?current?.dataset.category:undefined,paused=current?.classList.contains("still");
    if(panel.querySelector(".choices"))panel.close();
    cleanup();
    current?.remove();
    main.insertAdjacentHTML("afterbegin",banner(central,esc,icon));
    installSlider(active,paused);
  }else if($(".filters")){
    const select=$(".filters select");
    const value=select.value;
    select.replaceChildren(new Option("All products",""),...cats().map(([k,v])=>new Option(v,k,false,k===value)));
    if(value&&!Object.hasOwn(groups,value))location.hash="products";
    else if(value)$(".tools h1").textContent=groups[value];
  }
}
setInterval(updateCategories,15000);
window.addEventListener("pageshow",e=>{if(e.persisted)updateCategories()});
document.addEventListener("visibilitychange",updateCategories);
}
