import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {newWorkspace} from "../waqia-connected/provision.mjs";
import {migrateUsdPrices} from "../../scripts/migrate-waqia-usd-prices.mjs";
import {adminPrices,offers,setPrice,setProductUsd} from "../../lib/waqia/connected.mjs";
import {readUsdPrices} from "../../lib/waqia-usd/price-book.mjs";
import {catalogue} from "../../lib/waqia-usd/catalog.mjs";

function setup(){
  const dir=newWorkspace(),id=randomUUID(),product=randomUUID();
  const admin={user:{id},profile:{id,role:"admin",accountRole:"admin",status:"active",archived_at:null,full_name:"HQ"}};
  const input={product,variant:"",unit:"",usd:"125.05",revision:"0",usdRevision:"0",published:"1",available:"0",expires:""};
  const save=overrides=>setPrice(dir,admin,{...input,...overrides});
  const rmb=()=>adminPrices(dir,admin).get(product+":");
  const usd=()=>readUsdPrices(dir).get(product);
  return {dir,product,admin,input,save,rmb,usd};
}

test("Saving USD alone leaves RMB offers, stock, copy and revisions alone",()=>{
  const {dir,save,rmb,usd,input,admin,product}=setup();
  save({copy:{zhName:""}});
  assert.equal(rmb(),undefined);
  assert.deepEqual(usd(),{cents:12505,revision:1});
  migrateUsdPrices(dir);
  assert.deepEqual(usd(),{cents:12505,revision:1});
  const rmbFields={unit:"600.10",available:"4",copy:{zhName:"显示器"}};
  save({...rmbFields,usd:"0.01",usdRevision:"1"});
  const before=rmb();
  assert.equal(before.unit,60010);
  assert.equal(before.available,4);
  assert.deepEqual(usd(),{cents:1,revision:2});
  save({...rmbFields,usd:"99999999.99",usdRevision:"2",revision:"1"});
  assert.deepEqual(rmb(),before);
  assert.deepEqual(usd(),{cents:9999999999,revision:3});
  const [offer]=offers(dir,[{product,variant:"",id:product}],true,product);
  assert.equal(offer.price,60010);
  assert(!("usdCents" in offer));
  const legacy={...input,revision:"1",unit:"700",available:"3",published:"0"};
  delete legacy.usd;delete legacy.usdRevision;
  setPrice(dir,admin,legacy);
  assert.deepEqual(usd(),{cents:9999999999,revision:3});
  assert.equal(rmb().published,0);
});

test("Both prices commit together and stale or invalid edits cannot partially apply",()=>{
  const {save,rmb,usd,input,admin,dir}=setup();
  assert.throws(()=>setPrice(dir,{...admin,profile:{...admin.profile,role:"employee",accountRole:"employee"}},input),/denied/);
  for(const usd of ["0","0.00","-1","1e2","17.543","1,500","100000000","NaN","$3",undefined]){
    assert.throws(()=>save({unit:"550",usd}),/price/);
  }
  assert.equal(rmb(),undefined);
  assert.equal(usd(),undefined);
  save({unit:"550"});
  const next={unit:"600",usd:"75",usdRevision:"1",revision:"1"};
  assert.throws(()=>save({...next,expires:"2000-01-01"}),/date/);
  assert.throws(()=>save({...next,usdRevision:"0"}),/stale/);
  assert.throws(()=>save({...next,revision:"0"}),/stale/);
  assert.equal(rmb().unit,55000);
  assert.deepEqual(usd(),{cents:12505,revision:1});
  save({...next,usd:""});
  assert.deepEqual(usd(),{cents:null,revision:2});
  assert.throws(()=>save({...next,revision:"2"}),/stale/);
  assert.equal(rmb().unit,60000);
});

test("Only active public product IDs get USD, with independent RMB variants and no private fields",()=>{
  const {dir,product,save,admin,input,rmb}=setup();
  setProductUsd(dir,admin,input);
  assert.equal(rmb(),undefined);
  assert.throws(()=>setProductUsd(dir,admin,input),/stale/);
  save({variant:randomUUID(),unit:"77",usdRevision:"1"});
  assert.throws(()=>save({variant:randomUUID(),unit:"75",usd:"80"}),/stale/);
  const p={id:product,slug:"network-card",name:"Network card",status:"active",public_catalogue_visible:true,archived_at:null,regular_price:900};
  const read=overrides=>catalogue([{...p,...overrides}],readUsdPrices(dir)).items[0];
  assert.equal(read({slug:"renamed"}).usdCents,12505);
  assert.equal(read({id:randomUUID()}).usdCents,undefined);
  assert.equal(read({public_catalogue_visible:false}),undefined);
  assert.equal(read({status:"draft"}),undefined);
  assert.deepEqual(Object.keys(read({})).sort(),["brand","cat","desc","id","name","short","summary","usdCents"]);
  save({usdRevision:"1",usd:""});
  assert(!("usdCents" in read({})));
});
