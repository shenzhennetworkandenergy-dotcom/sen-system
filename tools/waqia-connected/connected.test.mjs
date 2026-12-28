import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { newWorkspace } from "./provision.mjs";
import { save, detail } from "../../lib/customers/shenzhen-register.ts";
import { hasAccount, customer, startCode, verifyCode, login, pending, offers, requestQuotes,
  logout, adminPrices, setPrice, localOnly, parseFen } from "../../lib/waqia/connected.mjs";

const id=randomUUID();
const admin={user:{id},profile:{id,role:"admin",accountRole:"admin",status:"active",archived_at:null,full_name:"HQ"}};
const employee={...admin,profile:{...admin.profile,role:"employee",accountRole:"employee"}};
const email="shenzhen@example.test";
function register(dir, address=email) {
  const token=startCode(dir,address,()=>"test-digest");
  return verifyCode(dir,token,address,"test-digest","test-verifier");
}
test("portal is off unless running the explicit local workspace",()=>{
  assert.equal(localOnly({}),false);
  assert.equal(localOnly({NODE_ENV:"production",SEN_WAQIA_CONNECTED:"local-only",SEN_SHENZHEN_CUSTOMERS:"central-admin",
    SEN_SHENZHEN_TEST_DIR:"sen-sz-connected-test",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:46301"}),false);
});
test("verification is single-use, bounded and never claims a manual contact",()=>{
  const dir=newWorkspace();
  const nonce=startCode(dir,email,()=>"correct");
  for(let i=0;i<5;i++) assert.equal(verifyCode(dir,nonce,email,"wrong","pin"),null);
  assert.equal(pending(dir,nonce),null);
  assert.equal(verifyCode(dir,nonce,email,"correct","pin"),null);
  assert.equal(hasAccount(dir,email),false);
  save(dir,admin,{op:"create",name:"Manual",email,phone:"",company:"",category:""});
  assert.equal(register(dir),null);
  assert.equal(hasAccount(dir,email),false);
  const other="sample@example.test";
  const active=startCode(dir,other,()=>"correct");
  assert(verifyCode(dir,active,other,"correct","pin"));
  assert.equal(verifyCode(dir,active,other,"correct","pin"),null);
});
test("customer sessions respect lockout, archive, logout and account identity",()=>{
  const dir=newWorkspace();
  const session=register(dir), c=customer(dir,session);
  assert.equal(c.email,email);
  logout(dir,session);
  assert.equal(customer(dir,session),null);
  const token=login(dir,email,"test-verifier");
  assert.equal(customer(dir,token).id,c.id);
  for(let i=0;i<5;i++) assert.equal(login(dir,email,"bad"),null);
  assert.equal(login(dir,email,"test-verifier"),null);
  save(dir,admin,{op:"archive",id:c.id,revision:"1"});
  assert.equal(customer(dir,token),null);
  assert.equal(register(dir),null);
  save(dir,admin,{op:"restore",id:c.id,revision:"2"});
  assert.equal(customer(dir,token),null);
});
test("separate fen per variant, strict admin access, revision checks, snapshots and rollback",()=>{
  const dir=newWorkspace(), product=randomUUID();
  assert.equal(parseFen("0.01"),1);
  for(const bad of ["-1","0","1.005","1e3","01","NaN"]) assert.throws(()=>parseFen(bad));
  const items=[1,2].map(i=>{const variant=randomUUID();return {id:variant,product,variant,sku:"GW"+i,name:"Gateway"};});
  const write={product,variant:items[0].id,unit:"280.50",expires:"",available:"6",revision:"0",published:"1"};
  assert.throws(()=>setPrice(dir,employee,write));
  assert.throws(()=>adminPrices(dir,employee));
  assert.equal(offers(dir,items).length,0);
  setPrice(dir,admin,write);
  assert.throws(()=>setPrice(dir,admin,write),/stale/);
  assert.throws(()=>setPrice(dir,admin,{...write,expires:"2020-01-01",revision:"1"}),/date/);
  setPrice(dir,admin,{...write,variant:items[1].id,unit:""});
  assert.deepEqual(offers(dir,items).map(i=>i.price),[28050,null]);
  const token=register(dir), other=register(dir,"another@example.test");
  const lines=items.map(i=>({id:i.id,quantity:2,revision:1}));
  const submit=(selected,request=randomUUID())=>requestQuotes(dir,token,selected,items,request);
  assert.throws(()=>submit(lines),/stale/);
  assert.equal(customer(dir,token).quotes.length,0);
  const key=randomUUID();
  submit([lines[0]],key);
  submit([lines[0]],key);
  setPrice(dir,admin,{...write,unit:"245.00",revision:"1"});
  assert.throws(()=>submit([lines[0]]),/stale/);
  const c=customer(dir,token);
  assert.equal(c.quotes.length,1);
  assert.equal(c.quotes[0].unit,28050);
  assert.equal(customer(dir,other).quotes.length,0);
  assert.equal(detail(dir,admin,c.id).quotes[0].id,c.quotes[0].id);
  assert.throws(()=>detail(dir,employee,c.id));
  setPrice(dir,admin,{...write,published:"0",revision:"2"});
  assert.equal(offers(dir,items).length,1);
});
