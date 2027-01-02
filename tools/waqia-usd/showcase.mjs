import {scenes, applyArt} from "/waqia-usd/options.mjs";
export {scenes};
export function banner(categories,esc,icon){
  if(!categories.length)return "";
  const list=scenes(categories);
  return `<section aria-label="Business categories" aria-roledescription="carousel" class="banner">
    <div class="stage">
      <div class="light"></div><div class="floor"></div><img class="slide-image" alt="">
      <div class="studio" aria-hidden="true"></div>
      <div class="frame show"><div class="copy">
        <h1></h1><p></p><a class="pill">Learn more</a>
      </div></div>
    </div>
    <button class="prev" aria-label="Previous category">${icon("prev")}</button>
    <button class="next" aria-label="Next category">${icon("next")}</button>
    <div class="rail">
      <button class="directory" aria-label="All categories" aria-haspopup="dialog">
        <svg viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 1h6v6H1zM11 1h6v6h-6zM1 11h6v6H1zM11 11h6v6h-6z"/></svg><span></span>
      </button>
      <div class="strip">${list.map(c=>`<button class="track" aria-label="${esc(c.name)}"><i></i><b>${esc(c.name)}</b><span>${esc(c.summary)}</span></button>`).join("")}</div>
      <button class="pause" aria-label="Pause slideshow"></button>
    </div></section>`;
}
export function carousel(root,categories,{esc,icon,popup,start="",reduced,paused:previousPause=false}){
  const list=scenes(categories);
  if(!list.length)return ()=>{};
  const $=s=>root.querySelector(s);
  const tabs=[...root.querySelectorAll(".track")],strip=$(".strip"),host=$(".studio");
  const pause=$(".pause"),copy=$(".copy"),stage=$(".stage"),directory=$(".directory");
  let index=Math.max(0,list.findIndex(c=>c.slug===start)),elapsed=0,prev=0,timer,closed=false;
  let paused=previousPause||reduced(),visible=false,drag=null,engine=null,loading=true,fallback=null;
  const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
  const clean=new AbortController(),options={signal:clean.signal};
  const blocked=()=>document.hidden||!visible||loading||paused||document.querySelector("dialog[open],.dropdown:not([hidden])");
  function paint(){
    const fraction=elapsed/(list[index].seconds*1000);
    tabs[index].querySelector("i").style.transform="scaleX("+fraction+")";
    if(engine && list[index].mode!=="image")engine.paint((fraction*list[index].cycles)%1);
    if(fallback){
      const cycle=fraction*list[index].cycles;
      fallback.style.transform="perspective(760px) rotateX("+(-17+9*Math.sin(cycle*6.283))+"deg) rotateY("+(cycle*360+32)+"deg)";
    }
  }
  function backup(){
    engine?.dispose();engine=null;
    host.innerHTML='<div class="fallback">'+Array.from({length:6},()=>'<span>WAQIA</span>').join("")+'</div>';
    fallback=$(".fallback");loading=false;paint();
  }
  function run(now){
    timer=0;
    if(closed||blocked()){prev=0;return}
    if(prev)elapsed+=now-prev;
    prev=now;
    if(elapsed>=list[index].seconds*1000)move(index+1);
    else paint();
    restart();
  }
  function restart(){
    if(blocked()){prev=0;return}
    if(!timer&&!closed)timer=requestAnimationFrame(run);
  }
  function align(smooth){
    const tab=tabs[index];
    const count=Math.max(1,Math.round(strip.clientWidth/tab.offsetWidth));
    const target=tabs[Math.floor(index/count)*count];
    strip.scrollTo({left:target.offsetLeft,behavior:smooth&&!reduced()?"smooth":"instant"});
  }
  function move(n,initial=false){
    index=(n+list.length)%list.length;
    const c=list[index];
    elapsed=0;prev=0;
    root.dataset.category=c.slug;
    root.dataset.seconds=String(c.seconds);
    root.dataset.model=c.model;
    root.dataset.cycles=String(c.cycles);
    applyArt(stage,c);
    copy.querySelector("a").textContent=c.label;
    root.style.setProperty("--tint",c.edge);
    root.style.setProperty("--rim",c.rim);
    copy.querySelector("h1").textContent=c.heading;
    copy.querySelector("p").textContent=c.copy;
    copy.querySelector("a").href="#products/"+c.slug;
    copy.classList.toggle("long",c.heading.length>19);
    $(".directory span").textContent=String(index+1).padStart(2,"0")+" / "+list.length;
    tabs.forEach((el,i)=>{
      el.classList.toggle("active",i===index);
      el.setAttribute("aria-current",i===index?"true":"false");
      el.querySelector("i").style.transform="scaleX(0)";
      el.tabIndex=i===index?0:-1;
    });
    align(!initial);
    if(engine)engine.select(c);
    paint();
    if(!initial&&!reduced()){
      const tween={duration:520,easing:"cubic-bezier(.2,.75,.3,1)"};
      copy.animate([{opacity:.18,transform:"translateY(10px)"},{opacity:1}],tween);
      host.animate([{opacity:.1,transform:"translateX(5%)"},{opacity:1}],tween);
    }
  }
  function setPaused(value){
    paused=value;
    pause.innerHTML=icon(paused?"play":"pause");
    pause.setAttribute("aria-label",paused?"Play slideshow":"Pause slideshow");
    root.classList.toggle("still",paused);
    restart();
  }
  tabs.forEach((tab,i)=>tab.onclick=()=>move(i));
  pause.onclick=()=>setPaused(!paused);
  $(".prev").onclick=()=>move(index-1);
  $(".next").onclick=()=>move(index+1);
  directory.onclick=()=>{
    popup("All categories",`<div class="choices">${list.map((c,i)=>`<button aria-current="${i===index}"><span>${String(i+1).padStart(2,"0")}</span>${esc(c.name)}${icon("next")}</button>`).join("")}</div>`);
    document.querySelectorAll(".choices button").forEach((b,i)=>b.onclick=()=>{b.closest("dialog").close();move(i);restart()});
  };
  root.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    e.preventDefault();
    move(e.key==="Home"?0:e.key==="End"?list.length-1:index+(e.key==="ArrowRight"?1:-1));
    if(strip.contains(e.target))tabs[index].focus({preventScroll:true});
  };
  stage.addEventListener("touchstart",e=>{drag=e.touches.length===1?e.touches[0]:null},{...options,passive:true});
  stage.addEventListener("touchcancel",()=>{drag=null},options);
  stage.addEventListener("touchend",e=>{
    const end=e.changedTouches[0];if(!drag)return;
    const dx=end.clientX-drag.clientX;
    if(Math.abs(dx)>Math.max(45,Math.abs(end.clientY-drag.clientY)))move(index-Math.sign(dx));
    drag=null;
  },options);
  const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;restart()});
  const resize=new ResizeObserver(()=>{engine?.resize();align(false);paint()});
  const overlay=new MutationObserver(restart);
  overlay.observe(document.querySelector("dialog"),{attributes:true,attributeFilter:["open"]});
  overlay.observe(document.querySelector("#mast"),{attributes:true,subtree:true,attributeFilter:["hidden"]});
  document.addEventListener("visibilitychange",restart,options);
  reducedMotion.addEventListener("change",()=>setPaused(reduced()),options);
  root.addEventListener("focusin",e=>{if(e.target.matches(".copy a:focus-visible"))setPaused(true)},options);
  visibility.observe(root);resize.observe(host);resize.observe(strip);
  move(index,true);setPaused(paused);
  import("/waqia-usd/studio.mjs").then(({studio})=>{
    if(closed)return;
    engine=studio(host,backup);
    engine.select(list[index]);paint();loading=false;restart();
  }).catch(e=>{if(!closed){console.warn("Using the lightweight 3D view",e.message);backup();restart()}});
  return ()=>{
    closed=true;clean.abort();cancelAnimationFrame(timer);
    visibility.disconnect();resize.disconnect();overlay.disconnect();engine?.dispose();
  };
}
