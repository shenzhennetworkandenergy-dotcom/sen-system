import {chromium} from "playwright-core";
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
const assert=(ok,message)=>{if(!ok)throw Error(message)};
const address="http://127.0.0.1:46455/";
const ctx=await browser.newContext({viewport:{width:1360,height:820},reducedMotion:"reduce"});
const p=await ctx.newPage();p.setDefaultTimeout(5000);
const errors=[];p.on("pageerror",e=>errors.push(e.message));
const {list}=await (await ctx.request.get(address+"categories.json")).json();
const sample=list.slice();
while(sample.length<30){
  const k=sample.length+1;
  sample.push({slug:"sample-"+k,id:"preview-"+k,name:"Test category "+k,tagline:"Local review sample "+k});
}
let active=sample;
await p.route("**/api/waqia-usd",route=>route.fulfill({json:{list:active}}));
await p.goto(address);
await p.waitForSelector(".studio canvas");
assert(await p.locator(".track").count()===30,"Thirty categories expected");
for(let i=0;i<30;i++){
  const current=sample[i],name=await p.locator(".copy h1").innerText();
  assert(name===current.name,"Wrong heading "+i);
  assert(await p.locator(".copy a").getAttribute("href")==="#products/"+current.slug,"Wrong link "+i);
  assert(await p.locator(".track.active").evaluate(el=>{
    const tab=el.getBoundingClientRect(),rail=el.parentNode.getBoundingClientRect();
    return tab.left>=rail.left-1&&tab.right<=rail.right+1;
  }),"Active tab hidden "+i);
  await p.locator(".next").click();
}
assert(await p.locator(".copy h1").innerText()===sample[0].name,"Wrap wrong");
console.log("All 30 headings, links and visible selectors OK, last wraps to first.");
await p.locator(".prev").click();assert(await p.locator(".copy h1").innerText()===sample[29].name,"Previous wrap wrong");
await p.locator(".copy a").click();await p.waitForSelector(".catalogue .empty");
assert(await p.locator(".tools h1").textContent()===sample[29].name,"Empty category not accessible");
await p.locator("header .brand").click();await p.waitForSelector("canvas");
await p.locator(".directory").click();await p.locator(".choices button").nth(8).click();
await p.locator(".copy a").click();await p.waitForSelector(".catalogue .item");
assert(await p.locator(".filters select").inputValue()===sample[8].slug,"Wrong category in filter");
await p.locator("header .brand").click();await p.waitForSelector("canvas");
active=[{...sample[8],name:"Renamed item"},sample[2],sample[0]];
await p.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
await p.waitForFunction(()=>document.querySelector(".copy h1")?.textContent==="Renamed item");
assert(await p.locator(".track").count()===3,"Stale categories");
console.log("Empty category, directory, filters and dynamic renaming/reordering/removal OK");
await p.locator(".pause").click();
const progress=()=>p.locator(".track.active i").evaluate(el=>el.style.transform);
await p.waitForTimeout(550);
await p.locator(".pause").click();
const a=await progress();await p.waitForTimeout(400);
assert(a===await progress()&&a!=="scaleX(0)","Pause did not freeze progress");
await p.locator(".pause").click();await p.waitForTimeout(380);
assert(a!==await progress(),"Pause did not resume");
await p.setViewportSize({width:390,height:844});
await p.locator(".stage").evaluate(el=>{
 for(const [type,x] of [["touchstart",340],["touchend",80]]){
 const touch=new Touch({identifier:1,target:el,clientX:x,clientY:290});
 el.dispatchEvent(new TouchEvent(type,{touches:[touch],changedTouches:[touch]}));
 }
});
assert(await p.locator(".copy h1").innerText()===sample[2].name,"Mobile swipe failed");
await p.evaluate(()=>{document.querySelector(".studio canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()});
await p.waitForSelector(".fallback");
await p.locator(".next").click();
assert(await p.locator(".copy h1").innerText()===sample[0].name,"Lost canvas blocked navigation");
assert(!errors.length,errors.join("; "));
console.log("Reduced motion, pause / resume, touch and graphics fallback OK.");
await ctx.close();
}finally{await browser.close()}
