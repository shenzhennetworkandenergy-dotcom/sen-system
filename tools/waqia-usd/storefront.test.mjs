import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {catalogue,hasReview,matchesReview} from "../../lib/waqia-usd/catalog.mjs";
import {productDetails} from "../../lib/waqia-usd/product-details.mjs";
import {usdDestination,storefrontPolicy,storeFiles,storePath} from "../../lib/waqia-usd/site.mjs";
import {publication} from "../../lib/waqia-usd/state.mjs";

const row={id:"private-id",status:"active",public_catalogue_visible:true,archived_at:null,slug:"relay",
  business_category_id:"id",category:{slug:"energy",is_active:true,archived_at:null},brands:{name:"SEN"},
  model_number:"R2",name:"Relay",short_description:"<b>Contactor</b> &amp; switch",regular_price:150,
  currency:"BDT",available:11,private_notes:"private",storage_path:"secret",stock_status:"out_of_stock"};

test("all storefront assets pass both the deployed Caddy visitor rules and USD routing",()=>{
  const config=readFileSync(new URL("../../deploy/waqia-usd/site.caddy",import.meta.url),"utf8");
  const visitor=config.match(/@visitor\s*\{([^}]+)\}/)[1];
  const paths=visitor.match(/^\s*path\s+(.+)$/m)[1].trim().split(/\s+/);
  for(const file of storeFiles){
    const url=file==="index.html"?"/":storePath(file);
    assert.ok(paths.some(p=>p.endsWith("*")?url.startsWith(p.slice(0,-1)):url===p),"Blocked by Caddy: "+url);
    assert.equal(usdDestination(url,"GET"),"/waqia-usd/store/"+file);
  }
  assert.equal(usdDestination("/media/unlisted.svg","GET"),null);
});
test("USD host has a narrow read-only allowlist",()=>{
  for(const path of ["/","/catalog.json","/shop.mjs","/api/waqia-usd","/api/waqia-usd/photo/relay","/waqia-usd/vendor/three.module.min.js",
    "/media/waqia-company.svg","/media/waqia-on-black.svg","/media/waqia-icon.svg","/media/waqia-icon-32.png","/media/waqia-touch.png"]){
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
    assert.equal(productDetails({...row,...patch}),null);
  }
});
test("details preserve English feature lists and tables without adding them to the catalogue",()=>{
  const motor={...row,sku:"SEN-0408",manufacturer_part_number:"P-001",country_of_origin:"China",
    serial_tracking_required:false,description:"<h2>Motor</h2><h3>Key features</h3><ul><li>Two leads</li></ul>"+
      "<h3>Specifications</h3><table><tr><th>Supply</th><td>1.5–3V DC</td></tr></table>",
    specifications:{part_type:"DC motor",options:["Red","Blue"],temperature:"30 °C",resistance:"10 Ω",count:0}};
  const details=productDetails(motor);
  assert.equal(details.id,"relay");
  assert.match(details.overview,/<h3>Motor<\/h3>.*<li>Two leads<\/li>.*<th>Supply<\/th><td>1.5–3V DC<\/td>/);
  assert.deepEqual(details.information,[["SKU","SEN-0408"],["Model number","R2"],
    ["Manufacturer part number","P-001"],["Brand","SEN"],["Country of origin","China"],["Serial tracking","Not required"]]);
  assert.deepEqual(details.specifications,[["part type","DC motor"],["options","Red, Blue"],["temperature","30 °C"],["resistance","10 Ω"],["count","0"]]);
  assert.deepEqual(catalogue([motor]),catalogue([row]));
});
test("detail responses drop foreign prices, unreviewed media, executable markup and private fields",()=>{
  const details=productDetails({...row,brands:[{name:"Qiangshi (强世)"}],
    description:'<p style="color:red">Use <strong>indoors</strong></p><img src="https://example.com/image">'+
      '<a href="https://example.com">Guide</a><script>private</script><p>BDT 200</p><p>&#2547; 400</p>'+
      '<p>中文</p><p>বাংলা</p><p>Size &amp; fit</p>',
    specifications:{price:"USD 50",market:"RMB 12",stock:4,private_notes:"hidden",
      nested:{internal:"secret"},normal:"OK",safety:"<iframe>"}
  });
  assert.equal(details.overview,"<p>Use <strong>indoors</strong></p>Guide<p>Size &amp; fit</p>");
  assert.deepEqual(details.information,[["Model number","R2"],["Brand","Qiangshi"]]);
  assert.deepEqual(details.specifications,[["normal","OK"]]);
  assert.doesNotMatch(JSON.stringify(details),/private-id|available|regular_price|storage_path|hidden|secret/);
  assert.equal(productDetails(null),null);
  assert.deepEqual(productDetails({...row,model_number:null,brands:[],specifications:null}),
    {id:"relay",overview:"",information:[],specifications:[]});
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
