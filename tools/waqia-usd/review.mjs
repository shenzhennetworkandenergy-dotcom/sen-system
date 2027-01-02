import {readPrices} from "./prices.mjs";
const {items}=await fetch("/catalog.json").then(r=>r.json());
const ids=new Set(items.map(p=>p.id));
const file=document.querySelector("#file"),save=document.querySelector("#save"),result=document.querySelector("#result");
const key="waqia-usd-prices-v1";
let next;
function count(){result.textContent=`${Object.keys(JSON.parse(localStorage.getItem(key)||"{}")).length} USD prices currently in this browser.`}
count();
file.onchange=async()=>{
  save.disabled=true;
  const f=file.files[0];
  if(!f)return count();
  try{
    if(f.size>2000000)throw Error("Select a CSV under 2 MB.");
    const prices=readPrices(await f.text(),ids);
    if(f!==file.files[0])return;
    next=Object.fromEntries(prices);
    result.textContent=`Ready to preview ${prices.size} prices. ${items.length-prices.size} products will show “Request USD price”.`;
    save.disabled=!prices.size;
  }catch(e){result.textContent=e.message}
};
save.onclick=()=>{localStorage.setItem(key,JSON.stringify(next));save.disabled=true;count()};
document.querySelector("#remove").onclick=()=>{localStorage.removeItem(key);save.disabled=true;file.value="";count()};
