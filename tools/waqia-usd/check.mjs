import {chromium} from "playwright-core";
const url=process.env.WAQIA_TEST_PORT==="46459"?"http://127.0.0.1:46459":"http://127.0.0.1:46455";
const ensure=(ok,message)=>{if(!ok)throw Error(message)};
const errors=[];
const browserChecks=async browser=>{
 const context=await browser.newContext({viewport:{width:1440,height:880},reducedMotion:"reduce"});
 context.on("page",p=>{
  p.setDefaultTimeout(4500);
  p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{if(m.type()==="error")errors.push(m.location().url+' '+m.text().slice(0,150))});
  p.on("response",r=>{if(!r.ok()&&r.status()!==304)errors.push(`${r.status()} ${r.url()}`)});
 });
 const data=await (await context.request.get(url+"/catalog.json")).json();
 const csv=await (await context.request.get(url+"/prices.csv")).text();
 ensure(data.items.length===new Set(data.items.map(p=>p.id)).size,"Distinct catalogue IDs");
 ensure(csv.trim().split("\n").length===data.items.length+1,"Template size");
 ensure(!/[\u0980-\u09ff\u4e00-\u9fff৳]|(\bBDT\b|\bCNY\b|\bRMB\b)/.test(JSON.stringify(data)),"Language or currency");
 const {list}=await (await context.request.get(url+"/categories.json")).json();
 const page=await context.newPage();
 await page.goto(url);
 await page.waitForSelector(".featured .picture img");
 const count=async sel=>page.locator(sel).count();
 ensure(await count(".grid .item")===8,"Home grid");
 await page.evaluate(()=>document.fonts.ready);
 for(const [id,src] of [["mast","/media/waqia-company.svg"],["end","/media/waqia-on-black.svg"]]){
   const logo=page.locator("#"+id+' a.brand[href="#home"] img');
   ensure(await logo.evaluate(img=>new URL(img.src).pathname)===src,"Waqia logo in "+id);
   await logo.evaluate(img=>img.decode());
 }
 const icons=await page.locator('link[rel="icon"],link[rel="apple-touch-icon"]').evaluateAll(links=>links.map(el=>el.href));
 for(const icon of ["waqia-icon.svg","waqia-icon-32.png","waqia-touch.png"]){
   ensure(icons.some(src=>new URL(src).pathname==="/media/"+icon),"Waqia icon "+icon);
 }
 await page.evaluate(urls=>Promise.all(urls.map(src=>{const img=new Image();img.src=src;return img.decode()})),icons);
 for(const [w,n] of [[320,1],[390,2],[670,2],[768,3],[1024,4],[1440,4],[1920,4]]){
    await page.setViewportSize({width:w,height:900});
    const fits=await page.evaluate(()=>{
      const logo=document.querySelector("#mast .brand img").getBoundingClientRect();
      const next=document.querySelector(innerWidth>1000?"nav":".open-search").getBoundingClientRect();
      return logo.width>140&&logo.top>=0&&logo.bottom<=document.querySelector("#mast").offsetHeight&&logo.right<next.left;
    });
    ensure(fits,"Header logo fit at "+w);
    const [overflow,col]=await page.evaluate(()=>[document.documentElement.scrollWidth-window.innerWidth,getComputedStyle(document.querySelector(".grid")).gridTemplateColumns.split(" ").length]);
    ensure(!overflow&&col===n,"Grid size "+w+" "+overflow+" "+col);
 }
 console.log("Home layout OK at 7 widths");
 await page.locator(".next").click();
 ensure(await page.locator(".frame.show h1").innerText()===list[1].name,"Next slide");
 await page.locator(".prev").click();await page.locator(".track").nth(2).click();
 ensure(await page.locator(".frame.show h1").innerText()===list[2].name,"Tab");
 await page.locator(".pause").click();
 ensure(await page.locator(".pause").getAttribute("aria-label")==="Pause slideshow","Slideshow toggle");
 await page.locator(".pause").click();
 await page.locator("nav button").first().hover();
 await page.locator("#menu0 .all").click();
 await page.waitForSelector(".catalogue");
 while(await page.locator(".more").isVisible())await page.locator(".more").click();
 ensure(await count(".catalogue .item")===data.items.length,"Product count");
 const broken=await page.evaluate(async()=>{
    const imgs=[...document.images],broken=[];
    while(imgs.length)await Promise.all(imgs.splice(0,6).map(async i=>{i.loading="eager";try{await i.decode()}catch{broken.push(i.src)}}));
    return broken;
 });
 ensure(!broken.length,"Broken photos "+broken.join(","));
 ensure(await count(".picture img")===data.items.filter(i=>i.image).length,"Photo count");
 console.log("Full grid OK",data.items.length,await count(".picture img"),"verified images");
 await page.selectOption(".filters select","garments");
 await page.waitForFunction(()=>location.hash==="#products/garments"&&document.querySelector(".filters select")?.value==="garments"&&!document.querySelector(".picture img"));
 await page.locator(".open-search").click();
 await page.fill("#panel input","ZT410");
 await page.locator(".hits>a").first().click();await page.waitForSelector(".detail");
 await page.locator(".view-photo").click();await page.waitForSelector(".zoom");await page.keyboard.press("Escape");
 ensure(await page.locator(".view strong").textContent()==="Request USD price","Missing price state");
 console.log("Search, filtering and enlarged photo OK");
 const prices=await context.newPage();
 await prices.goto(url+"/review.html");
 const row=csv.trim().split(/\r?\n/).slice(0,2).join("\r\n").replace(/""$/,'"12.35"');
 async function load(buffer){
   await prices.setInputFiles("#file",{name:"preview.csv",mimeType:"text/csv",buffer:Buffer.from(buffer)});
 }
 await load(row+"\r\n"+row.split("\r\n")[1]);
 await prices.waitForFunction(()=>document.querySelector("#result").textContent.includes("duplicate"));
 ensure(await prices.isDisabled("#save"),"Duplicate input");
 await load(row);await prices.click("#save");
 await page.waitForFunction(()=>document.querySelector(".view strong").textContent==="US$12.35");
 await page.fill("#request input","3");await page.click("#request button");
 await page.waitForSelector(".draft");
 ensure((await page.locator(".draft").innerText()).includes("US$37.05"),"Quote calculation");
 await page.goBack();await page.waitForSelector(".detail");
 await page.locator(".brand").first().click();
 await page.waitForSelector(".featured");
 ensure(await page.locator(".amount").first().textContent()==="US$12.35","Card price");
 await prices.click("#remove");await page.waitForFunction(()=>document.querySelector(".amount").textContent.includes("Request"));
 await page.setViewportSize({width:390,height:844});
 await page.locator(".hamburger").click();
 await page.locator("dialog summary").first().click();await page.locator("dialog .all").click();
 await page.waitForSelector(".catalogue");ensure(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),"Mobile products overflow");
 await page.locator(".quote").click();await page.waitForSelector(".line");await page.locator(".line button").click();
 ensure(await count(".line")===0,"Remove item");
 console.log("CSV, price on card, detail, quote, removal and mobile menu OK");
 ensure(errors.length===0,errors.join("\n"));
 await context.close();
};

const browser=await chromium.launch({channel:"chrome",headless:true});
try{await browserChecks(browser)}finally{await browser.close()}
