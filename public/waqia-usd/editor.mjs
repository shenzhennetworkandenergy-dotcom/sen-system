import {models,defaults,limits,scene,applyArt} from "./options.mjs";

const $=s=>document.querySelector(s);
const field=k=>document.getElementById(k);
const local=document.documentElement.hasAttribute("data-local");
const endpoint="/api/waqia-usd/manage";
const site=$("#visit").href;
const modes=[...document.querySelectorAll(".modes button")];
const form=$("#settings"),host=$(".studio"),stage=$(".stage");
const fields=["model","seconds","cycles",...Object.keys(limits)];
let categories=[],active,values,engine,modelKey,display,elapsed=0,last=0;
let busy=false,playing=!matchMedia("(prefers-reduced-motion: reduce)").matches,visible=true;
const dirty=()=>!!active && Object.keys(defaults).some(k=>values[k]!==active.draft[k]);
const changed=()=>dirty() || busy;
const warn=message=>{
  $("#error").textContent=message;
  $("#error").hidden=!message;
};
function actions(message=""){
  $("#save").disabled=busy||!dirty();
  $("#publish").disabled=busy||dirty()||!active?.changed;
  $("#discard").disabled=busy||(!dirty()&&!active?.changed);
  $("#restore").hidden=!active?.canRestore;
  $("#restore").disabled=busy||dirty()||active?.changed;
  $("#status").dataset.dirty=String(dirty());
  $("#status").textContent=message||(dirty()?"Unsaved changes":active?.changed?"Draft saved":active?.custom?(local?"Applied locally":"Published"):"Using defaults");
}
async function request(payload){
  const image=payload instanceof File;
  const result=await fetch(endpoint,payload?{method:"POST",headers:{
    "x-waqia-usd":image?"image":"edit","Content-Type":image?payload.type:"application/json"
  },body:image?payload:JSON.stringify(payload)}:{cache:"no-store"});
  const data=await result.json();
  if(!result.ok)throw Error(data.error||"Slide service unavailable.");
  return data;
}
function renderList(){
  const filter=$("#search").value.trim().toLowerCase();
  const list=$("#list");
  list.replaceChildren();
  $("#count").textContent=categories.length;
  categories.forEach((item,i)=>{
    if(!item.name.toLowerCase().includes(filter))return;
    const button=document.createElement("button");
    button.type="button";
    button.dataset.slug=item.slug;
    button.setAttribute("aria-current",String(item.id===active?.id));
    const number=document.createElement("span"),duration=document.createElement("small");
    number.className="number";number.textContent=String(i+1).padStart(2,"0");
    duration.textContent=item.draft.seconds+"s";
    button.append(number,item.name);
    if(item.changed){
      const badge=document.createElement("em");badge.textContent="Draft";button.append(badge);
    }
    button.append(duration);
    button.onclick=()=>{
      if(busy||item===active)return;
      if(!dirty()||confirm("Discard unsaved edits to "+active.name+"?"))select(item);
    };
    list.append(button);
  });
  if(!list.childElementCount)list.innerHTML='<small class="empty">No matching categories</small>';
}
function paint(){
  if(!display)return;
  const fraction=elapsed/(display.seconds*1000);
  $(".track i").style.transform="scaleX("+fraction+")";
  $("#timer").textContent=(elapsed/1000).toFixed(1)+"s";
  if(display.mode!=="image")engine?.paint((fraction*display.cycles)%1);
}
function frame(now){
  if(!document.hidden&&visible&&playing&&display){
    if(last)elapsed=(elapsed+(now-last))%(display.seconds*1000);
    last=now;paint();
  }else last=0;
  requestAnimationFrame(frame);
}
function playback(){
  $("#play").setAttribute("aria-label",playing?"Pause preview":"Play preview");
  $("#play").innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="'+(playing?"M3 2h4v12H3zM9 2h4v12H9z":"M3 1v14l11-7z")+'"/></svg>';
}
function preview(reset=false){
  const seconds=Number.isInteger(values.seconds)&&values.seconds>=2&&values.seconds<=60?values.seconds:8;
  display=scene(active,{...values,seconds});
  $(".copy h2").textContent=display.heading;
  $(".copy p").textContent=display.copy;
  $(".cta").textContent=display.label;
  $("#duration").textContent=seconds+"s";
  $("#selection").textContent=active.name+" · "+display.summary;
  stage.style.setProperty("--tint",display.edge);
  applyArt(stage,display);
  modes.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===values.mode)));
  $("#model").disabled=$("#cycles").disabled=values.mode==="image";
  $("#thumb").hidden=$("#remove").hidden=!values.image;
  if(values.image && $("#thumb").getAttribute("src")!==values.image)$("#thumb").src=values.image;
  if(!values.image)$("#thumb").removeAttribute("src");
  $("#uploadText").textContent=values.image?"Replace image":"Upload image";
  $("#hint").textContent=!values.image && values.mode!=="model"?"Choose a picture to save this mode.":values.image && values.mode==="model"?"Select Image or 3D + image to show this picture.":"Use product or equipment photos without people.";
  if(reset){elapsed=0;last=0}
  const key=active.id+"/"+display.model;
  if(engine&&key!==modelKey){engine.select(display);modelKey=key}
  paint();actions();
}
function populate(source){
  values={...source};
  for(const k of fields)field(k).value=values[k];
  preview(true);
}
function select(item){
  active=item;warn("");renderList();
  const base=scene(item,defaults);
  $("#model").options[0].textContent="Automatic · "+(Object.hasOwn(models,item.slug)?models[item.slug]:models.parcel);
  for(const [key,value] of Object.entries({title:base.heading,details:base.copy,summary:base.summary,label:base.label})){
    field(key).placeholder=value;
    field(key).maxLength=limits[key];
  }
  $("#visit").href=site+"#home/"+item.slug;
  history.replaceState(null,"","#"+item.slug);
  populate(item.draft);
  revealSelection();
}
function revealSelection(){
  const list=$("#list"),selected=$("#list [aria-current=true]");
  if(!selected)return;
  const area=list.getBoundingClientRect(),box=selected.getBoundingClientRect();
  if(box.left<area.left||box.right>area.right)list.scrollLeft+=box.left-area.left;
  if(box.top<area.top||box.bottom>area.bottom)list.scrollTop+=box.top-area.top;
}
matchMedia("(max-width:760px)").addEventListener("change",revealSelection);
async function submit(action,file){
  if(busy)return;
  if(action==="save"&&!form.reportValidity())return;
  if(action==="discard"&&!active.changed){warn("");populate(active.draft);return}
  if(action==="discard"&&!confirm("Discard the saved draft for "+active.name+"?"))return;
  if(action==="restore"&&!confirm("Replace the current slide with the previous version of "+active.name+"?"))return;
  if(action==="publish"&&!local&&!confirm("Publish this slide on Waqia USD for "+active.name+"?"))return;
  busy=true;form.inert=true;warn("");actions(file?"Preparing image…":"Saving…");
  let message="";
  try{
    const data=await request(file||{action,id:active.id,revision:active.revision,...(action==="save"?{draft:values}:{})});
    if(file){
      values.image=data.image;
      if(values.mode==="model")values.mode="both";
      preview(true);
    }else{
      categories=categories.map(item=>item.id===data.id?data:item);select(data);
      message={save:data.changed?"Draft saved":"No pending changes",publish:local?"Applied locally":"Published",discard:"Draft discarded",restore:"Previous version restored"}[action];
    }
  }catch(error){warn(error.message)}
  finally{busy=false;form.inert=false;actions(message)}
}
for(const [key,name] of Object.entries(models))$("#model").add(new Option(name,key));
for(const k of fields)field(k).oninput=()=>{
  values[k]=["seconds","cycles"].includes(k)?Number(field(k).value):field(k).value;
  warn("");preview(["model","seconds","cycles"].includes(k));
};
for(const button of modes)button.onclick=()=>{warn("");values.mode=button.dataset.mode;preview(true)};
$("#file").onchange=e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file)return;
  if(file.size>4000000)return warn("Choose a file up to 4 MB.");
  submit("image",file);
};
$("#remove").onclick=()=>{warn("");values.image="";values.mode="model";preview(true)};
$("#play").onclick=()=>{playing=!playing;last=0;playback()};
$("#reset").onclick=()=>{warn("");populate(defaults)};
$("#search").oninput=()=>{renderList();revealSelection()};
for(const action of ["save","publish","discard","restore"])field(action).onclick=()=>submit(action);
form.onsubmit=e=>{e.preventDefault();if(dirty())submit("save")};
window.addEventListener("beforeunload",e=>{if(changed()){e.preventDefault();e.returnValue=true}});
function graphicsFallback(){
  engine?.dispose();engine=null;
  host.textContent="3D preview unavailable on this device";
}
async function start(){
  const data=await request();
  categories=data.list;
  if(!categories.length){$("#status").textContent="No active categories";return}
  $("#workspace").hidden=false;
  select(categories.find(c=>c.slug===location.hash.slice(1))||categories[0]);
  playback();
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;last=0}).observe(stage);
  new ResizeObserver(()=>{engine?.resize();paint()}).observe(host);
  requestAnimationFrame(frame);
  try{
    const {studio}=await import("./studio.mjs");
    engine=studio(host,graphicsFallback);preview(true);
  }catch{graphicsFallback()}
}
start().catch(e=>{$("#status").textContent="Editor unavailable";warn(e.message)});
