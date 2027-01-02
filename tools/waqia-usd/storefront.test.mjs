import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {catalogue,hasReview,matchesReview} from "../../lib/waqia-usd/catalog.mjs";
import {usdDestination,storefrontPolicy} from "../../lib/waqia-usd/site.mjs";
import {publication} from "../../lib/waqia-usd/state.mjs";

const row={id:"private-id",status:"active",public_catalogue_visible:true,archived_at:null,slug:"relay",
  business_category_id:"id",category:{slug:"energy",is_active:true,archived_at:null},brands:{name:"SEN"},
  model_number:"R2",name:"Relay",short_description:"<b>Contactor</b> &amp; switch",regular_price:150,
  currency:"BDT",available:11,private_notes:"private",storage_path:"secret",stock_status:"out_of_stock"};

test("USD host has a narrow read-only allowlist",()=>{
  for(const path of ["/","/catalog.json","/shop.mjs","/api/waqia-usd","/api/waqia-usd/photo/relay","/waqia-usd/vendor/three.module.min.js",
    "/waqia-company.svg","/waqia-on-black.svg","/waqia-icon.svg","/waqia-icon-32.png","/waqia-touch.png"]){
    assert.ok(usdDestination(path,"GET"));assert.ok(usdDestination(path,"HEAD"));
    for(const method of ["POST","PUT","PATCH","DELETE","OPTIONS"])assert.equal(usdDestination(path,method),null);
  }
  for(const path of ["/prices.csv","/review.html","/api/waqia-usd/manage","/waqia-usd/editor.mjs","/local-data/slides.json","/api/waqia","/login","/checkout","/admin","/media/../admin","/api/waqia-usd/photo/../manage"]){
    assert.equal(usdDestination(path,"GET"),null);
  }
  assert.match(storefrontPolicy,/frame-ancestors 'none'/);
});
test("SEN availability, price and internal identifiers cannot enter the USD product projection",()=>{
  const {items,reviewPrices}=catalogue([row]);
  assert.equal(reviewPrices,undefined);
  assert.deepEqual(items,[{id:"relay",name:"Relay",brand:"SEN",short:"SEN R2",cat:"energy",desc:"Contactor & switch",summary:"Relay"}]);
  assert.equal(catalogue([{...row,category:null,business_category_id:null}]).items[0].cat,"others");
});
test("private, inactive, archived, malformed and inactive-category products are omitted",()=>{
  for(const patch of [{slug:'a" b'},{slug:"constructor"},{status:"draft"},{public_catalogue_visible:false},{archived_at:"2026-02-02"},
    {category:null},{category:{...row.category,is_active:false}},{category:{...row.category,archived_at:"2026-01-02"}}]){
    assert.deepEqual(catalogue([{...row,...patch}]).items,[]);
  }
});
test("only reviewed product bytes qualify, including static fallbacks",()=>{
  const bytes=readFileSync(new URL("../../public/products/servers/dell-r630.png",import.meta.url));
  const slug="dell-poweredge-r630-e5-2680-v4";
  assert.ok(matchesReview(slug,bytes));
  assert.equal(matchesReview(slug,Buffer.from("replaced")),false);
  assert.equal(hasReview("unreviewed"),false);
  assert.equal(matchesReview("dell-poweredge-r760",bytes),false);
});
test("non-English fields and local currency stay out of the English shop",()=>{
  const {items}=catalogue([{...row,name:"নাম",brands:{name:"电力"},short_description:"BDT 100",model_number:"24V"}]);
  assert.equal(items[0].name,"24V");assert.equal(items[0].desc,"24V");
  const [slide]=publication([{slug:"new-line",name:"বাংলা",tagline:"中文",id:"new"}],new Map());
  assert.equal(slide.name,"New Line");assert.equal(slide.tagline,"");
});
