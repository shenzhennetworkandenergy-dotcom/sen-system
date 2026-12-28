import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {newWorkspace} from "./provision.mjs";
import {offers,setPrice,adminPrices} from "../../lib/waqia/connected.mjs";
import {catalogueEnabled} from "../../lib/waqia/runtime.mjs";
import {localizedProduct,matchesProduct,alphabetic,orderable,specRows,publicText,chineseCopy} from "../../lib/waqia/catalogue.mjs";

test("catalogue requires a connected workspace and a separate explicit switch",()=>{
  const env={NODE_ENV:"development",SEN_WAQIA_CONNECTED:"local-only",SEN_SHENZHEN_CUSTOMERS:"central-admin",
    SEN_SHENZHEN_TEST_DIR:"sen-sz-connected-fixture",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:46321"};
  assert(!catalogueEnabled(env));
  assert(!catalogueEnabled({SEN_WAQIA_CATALOGUE:"public-v1"}));
  assert(catalogueEnabled({...env,SEN_WAQIA_CATALOGUE:"public-v1"}));
});

test("unpriced products remain searchable and branch prices cannot be inferred from another variant",()=>{
  const dir=newWorkspace(),id=randomUUID(),product=randomUUID();
  const admin={user:{id},profile:{id,role:"admin",accountRole:"admin",status:"active",archived_at:null,full_name:"HQ"}};
  const master=["AOC 12 Monitor","AOC 2 Monitor"].map((name,i)=>{
    const id=randomUUID();
    return {product,variant:id,id,name,sku:"DSP-0"+i,brand:"AOC"};
  });
  const read=()=>offers(dir,master,true,master[0].id);
  assert.equal(offers(dir,master).length,0);
  assert.deepEqual(read().map(p=>p.price),[null,null]);
  const base={product,variant:master[0].id,revision:"0",published:"1",unit:"1280.50",available:"0",expires:""};
  const copy={zhName:"高清显示器",zhDescription:"适合办公",zhFeatures:"支持 HDMI",zhSpecs:"屏幕尺寸：24 英寸"};
  setPrice(dir,admin,{...base,copy});
  assert.deepEqual(read().map(p=>p.price),[128050,null]);
  assert(!orderable(read()[0]));
  setPrice(dir,admin,{...base,available:"5",revision:"1"});
  assert(orderable(read()[0]));
  assert.equal(offers(dir,[{...master[0],displayOnly:true}],true)[0].price,null);
  assert.equal(localizedProduct(read()[0],"zh").description,"适合办公");
  assert.equal(localizedProduct(read()[0],"zh").specs[0][0],"屏幕尺寸");
  setPrice(dir,admin,{...base,available:"5",published:"0",revision:"2"});
  assert.equal(offers(dir,master).length,0);
  assert.deepEqual(read().map(p=>[p.price,p.available,p.revision]),[[null,0,0],[null,0,0]]);
  assert.equal(adminPrices(dir,admin).get(product+":"+base.variant).copy.zhName,copy.zhName);
  const items=read().map(p=>localizedProduct(p,"zh")).sort(alphabetic);
  assert.equal(items[0].sku,"DSP-01");
  for(const q of ["aoc","ＡＯＣ","dsp00","高清显示器","AOC-12"]) assert(matchesProduct(items[1].search,q));
  assert(!matchesProduct(items[1].search,"DSP-01"));
});
test("technical fields and public text suppress embedded amounts and internal information",()=>{
  const fields={ports:4,panel_type:"IPS",refresh_rate:"120 Hz",internal_notes:"hidden",warehouse:10,retail:18000,
    price:34000,discount:9,private_phone:"abc",custom:"<p>৳ ৫,০০০</p>",extra:{cost:5},zh_features:"文本"};
  const specs=specRows(fields);
  assert.deepEqual(specs.map(([,label])=>label),["端口","面板类型","刷新率"]);
  for(const term of ["18,500 BDT","Tk. ৫০০","18500 Tk","Price: 20","&#2547; 250","<span>BDT</span> 300","CNY 199.00"]){
    assert.equal(publicText("<p>HDMI</p>\n"+term+"<script>test</script>"),"HDMI");
  }
  assert.throws(()=>chineseCopy({zhDescription:"BDT 11000"}));
  const src={name:"AOC Monitor",model:"AOC-1",info:{specs,description:"Long original text"}};
  const zh=localizedProduct(src,"zh");
  assert.match(zh.description,/显示器/);
  assert.equal(localizedProduct({name:publicText("AOC 24″ Full HD Monitor")},"zh").name,"AOC 24 英寸全高清 显示器");
  assert(zh.features.includes("刷新率：120 Hz"));
  assert.equal(zh.original,src.info.description);
  assert.equal(localizedProduct(src,"en").description,src.info.description);
});
