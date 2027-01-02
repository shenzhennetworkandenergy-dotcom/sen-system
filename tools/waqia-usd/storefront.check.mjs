import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { request } from "node:http";

const url="http://127.0.0.1:46565",admin="http://127.0.0.1:46566";
const slug="industrial-automation",edit="/api/waqia-usd/manage";
const target=url+"/#home/"+slug;
const path="/api/waqia-usd";
const hostRequest=(path,method="GET")=>new Promise((resolve,reject)=>{
  request({host:"127.0.0.1",port:46567,method,path,headers:{host:"waqia.sen.com.bd"}},r=>{
    r.resume();resolve(r.statusCode);
  }).on("error",reject).end();
});
for(const route of ["/admin","/admin/website/waqia-usd",edit,"/review.html","/prices.csv","/local-data/items.json","/waqia-usd/editor.mjs","/api/waqia","/checkout","/account","/waqia-usd/store/index.html"])
  assert.equal(await hostRequest(route),404,route);
assert.equal(await hostRequest(path,"POST"),404);
assert.equal(await hostRequest("/","HEAD"),200);
console.log("Production USD host accepts public reads only. SEN, the RMB site, price preview and admin stay separate.");
const site=async()=>{const r=await fetch(url+path);assert.equal(r.status,200);return (await r.json()).list};
const before=await site();
const original=(await (await fetch(admin+edit)).json()).list.find(c=>c.slug===slug);
assert.ok(original&&!original.changed&&!original.canRestore,"Use a fresh rehearsal without pending edits or history.");
const catalog=await (await fetch(url+"/catalog.json")).json();
assert.ok(catalog.items.length);
assert.equal(new Set(catalog.items.map(p=>p.id)).size,catalog.items.length);
assert.ok(!/[\u0980-\u09ff\u4e00-\u9fff৳]|\b(BDT|CNY|RMB)\b|storage_path|inventory_balances|regular_price|reviewPrices/.test(JSON.stringify(catalog)));
const browser=await chromium.launch({channel:"chrome",headless:true});
const errors=[];
const ctx=await browser.newContext({viewport:{width:1440,height:1050},reducedMotion:"reduce"});
ctx.on("page",p=>{
  p.setDefaultTimeout(12000);
  p.on("pageerror",err=>errors.push(err.message));
  p.on("console",msg=>{if(msg.type()==="error")errors.push(msg.location().url.split("?")[0]+" "+msg.text().slice(0,120))});
});
const snap=async(p,name)=>{
  if(!process.env.WAQIA_SCREENSHOTS)return;
  await p.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll(".featured img")].map(img=>{img.loading="eager";return img.decode()}));
  });
  await p.screenshot({path:join(process.env.WAQIA_SCREENSHOTS,name+".png")});
};
const page=await ctx.newPage(),editor=await ctx.newPage();
editor.on("dialog",d=>d.accept());
const perform=async id=>{
  const response=editor.waitForResponse(r=>r.url()===admin+edit&&r.request().method()==="POST");
  await editor.click("#"+id);
  assert.equal((await response).status(),200);
  await editor.waitForFunction(()=>!document.querySelector("#settings").inert);
};
let saved=false,applied=false;
try{
  await page.goto(target);
  await page.waitForSelector(".studio canvas");
  await snap(page,"industrial");
  assert.equal(await page.locator(".track").count(),before.length);
  const header=await page.innerText(".copy h1");
  await editor.goto(admin+"/admin/website");
  await editor.getByText("Waqia USD · Category slides").click();
  await editor.click('[data-slug="'+slug+'"]');
  await editor.waitForSelector(".studio canvas");
  assert.equal(await editor.getAttribute("#visit","href"),target);
  await editor.fill("#title","Precision motion control");
  await editor.fill("#details","Explore drives, precision bearings and controls for industrial machinery.");
  await editor.fill("#summary","Drives & bearings");
  await editor.fill("#label","Explore products");
  await editor.fill("#seconds","5");
  await editor.selectOption("#cycles","2");
  await editor.selectOption("#model","industrial-components");
  await editor.setInputFiles("#file",fileURLToPath(new URL("../../public/waqia/assets/industrial-automation.webp",import.meta.url)));
  await editor.waitForSelector("#thumb:not([hidden])");
  await perform("save");saved=true;
  assert.deepEqual(await site(),before);
  assert.equal(await page.innerText(".copy h1"),header);
  await perform("publish");applied=true;
  const t=Date.now();
  await page.bringToFront();
  await page.waitForFunction(()=>document.querySelector(".copy h1")?.textContent==="Precision motion control",null,{timeout:22000});
  console.log("Draft withheld. Already-open homepage updated after local publication in",Date.now()-t,"ms.");
  const after=await site();
  assert.deepEqual(after.filter(c=>c.slug!==slug),before.filter(c=>c.slug!==slug));
  const slide=after.find(c=>c.slug===slug);
  assert.equal(await page.innerText(".copy p"),slide.settings.details);
  assert.equal(await page.innerText(".copy a"),"Explore products");
  assert.equal(await page.innerText(".track.active span"),"Drives & bearings");
  assert.equal(await page.getAttribute(".copy a","href"),"#products/"+slug);
  assert.equal(await page.getAttribute(".banner","data-model"),"industrial-components");
  assert.equal(await page.getAttribute(".banner","data-cycles"),"2");
  assert.equal(await page.getAttribute(".banner","data-seconds"),"5");
  assert.equal(await page.getAttribute(".stage","data-mode"),"both");
  assert.equal(await page.getAttribute(".slide-image","src"),slide.settings.image);
  await page.waitForFunction(()=>document.querySelector(".slide-image").naturalWidth>0);
  await snap(page,"published");await snap(editor,"editor");
  await page.click(".pause");
  const start=Date.now();
  await page.waitForFunction(()=>document.querySelector(".banner")?.dataset.category!=="industrial-automation");
  const elapsed=Date.now()-start;
  assert.ok(elapsed>=4500&&elapsed<7500,"duration "+elapsed);
  assert.equal(await page.getAttribute(".banner","data-seconds"),"8");
  console.log("Photo, model, loops, fields and link verified. Slide changed in",elapsed,"ms, then back to 8 s.");
  const mobile=await ctx.newPage();
  await mobile.setViewportSize({width:390,height:844});
  await mobile.goto(target);await mobile.waitForSelector(".slide-image");
  assert.equal(await mobile.innerText(".copy h1"),"Precision motion control");
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await snap(mobile,"mobile");
  await mobile.click(".copy a");
  await mobile.waitForSelector(".catalogue .item");
  assert.equal(await mobile.inputValue(".filters select"),slug);
  await mobile.close();
  await perform("restore");applied=false;saved=false;
  assert.deepEqual(await site(),before);
  await page.goto(url+"/#home/networking");await page.reload();
  await page.waitForSelector(".studio canvas");
  await snap(page,"homepage");
  await page.goto(url+"/#products");
  await page.waitForSelector(".catalogue .item");
  while(await page.locator(".more").isVisible())await page.click(".more");
  assert.equal(await page.locator(".catalogue .item").count(),catalog.items.length);
  const count=await page.evaluate(async()=>{
    let i=0;
    const imgs=[...document.querySelectorAll(".picture img")];
    while(imgs.length)await Promise.all(imgs.splice(0,5).map(async img=>{img.loading="eager";await img.decode();i++}));
    return i;
  });
  assert.equal(count,catalog.items.filter(p=>p.image).length);
  console.log("Restored initial publication. Verified",catalog.items.length,"products and",count,"decoded images.");
  await page.evaluate(()=>window.scrollTo(0,0));
  await snap(page,"catalogue");
  await page.locator(".catalogue .item").first().click();
  await page.waitForSelector(".view");
  assert.equal(await page.innerText(".view strong"),"Request USD price");
  await page.fill("#request input","3");await page.click("#request button");
  await page.waitForSelector(".draft .line");
  assert.equal(await page.inputValue(".line input"),"3");
  assert.deepEqual(errors,[]);
  console.log("Mobile, filter, quote and console checks passed.");
}finally{
  try{if(applied)await perform("restore");else if(saved)await perform("discard")}
  finally{await browser.close()}
}
