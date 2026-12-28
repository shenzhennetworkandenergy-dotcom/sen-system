import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { provision } from "../lib/customers/shenzhen-db.mjs";
import { centralOrigin, money, type Session } from "../lib/customers/shenzhen-scope.ts";
import { detail, linkedContactId, listContacts, save } from "../lib/customers/shenzhen-register.ts";

function actor() {
  const id=randomUUID();
  return {user:{id},profile:{id,full_name:"Test admin",role:"admin",accountRole:"admin",status:"active",archived_at:null}};
}
function fresh() {
  const dir=mkdtempSync(join(realpathSync(tmpdir()),"sen-sz-"));
  provision(dir);
  return dir;
}
const example={op:"create",name:"Test customer 客户",email:"customer@example.test",company:"Example",phone:"+86 (138) 0000-0000"};
const admin=actor();

test("scope is disabled by default, restricted to SEN and independent of the demo",()=>{
  const on={NODE_ENV:"production",SEN_SHENZHEN_CUSTOMERS:"central-admin"};
  for (const host of ["www.sen.com.bd","sen.com.bd"]) {
    assert.equal(centralOrigin(host,{}),null);
    assert.equal(centralOrigin(host,on),"https://"+host);
    assert.equal(centralOrigin(host,{...on,SEN_SHENZHEN_TEST_DIR:"preview"}),null);
  }
  for(const host of ["sen.com.bd.test","alattara.sen.com.bd","shenzhenwaqia.sen.com.bd","sen.localhost:46190",null]) {
    assert.equal(centralOrigin(host,on),null);
  }
});

test("all reads and writes reject inactive, impersonated, non-central and wrong-portal actors",()=>{
  const dir=fresh(), id=save(dir,admin,example);
  const others:Session[]=[
    {user:null,profile:null}, {...admin,user:actor().user},
    {...admin,user:{...admin.user,app_metadata:{powersemi_username:"other"}}},
    ...[{role:"employee"},{role:"customer"},{accountRole:"customer"},{accountRole:"employee"},
      {archived_at:"2025-01-01"},{status:"disabled"},{status:"suspended"}]
        .map(p=>({...admin,profile:{...admin.profile,...p}})),
  ];
  for (const who of others) {
    assert.throws(()=>listContacts(dir,who,{}),/denied/);
    assert.throws(()=>linkedContactId(dir,who,id),/denied/);
    assert.throws(()=>detail(dir,who,id),/denied/);
    assert.throws(()=>save(dir,who,example),/denied/);
    assert.throws(()=>save(dir,who,{op:"archive",id,revision:"1"}),/denied/);
  }
  assert.equal(listContacts(dir,admin,{}).total,1);
});

test("fresh register only, no writes when missing, no silent overwrite or automatic import",()=>{
  const dir=mkdtempSync(join(realpathSync(tmpdir()),"sen-sz-"));
  assert.throws(()=>listContacts(dir,admin,{}));
  assert.equal(existsSync(join(dir,"customers.sqlite")),false);
  provision(dir);
  assert.equal(listContacts(dir,admin,{}).total,0);
  const id=save(dir,admin,example);
  const before=readFileSync(join(dir,"customers.sqlite"));
  assert.throws(()=>provision(dir));
  assert.deepEqual(readFileSync(join(dir,"customers.sqlite")),before);
  assert.equal(detail(dir,actor(),id).contact.name,example.name);
  assert.throws(()=>detail(fresh(),actor(),id),/denied/);
});

test("explicit SEN links, exact duplicate protection and category scope survive reopening",()=>{
  const dir=fresh(),senId=randomUUID(),category={id:randomUUID(),name:"Networking"};
  const f={...example,senId,category:category.id};
  assert.throws(()=>save(dir,admin,f),/denied/);
  assert.throws(()=>save(dir,admin,f,{senId:randomUUID(),category}),/denied/);
  const id=save(dir,admin,f,{senId,category});
  assert.throws(()=>save(dir,admin,{...f,email:"different@example.test"},{senId,category}),/duplicate/);
  assert.throws(()=>save(dir,admin,{...example,email:"CUSTOMER@example.test"}),/duplicate/);
  assert.equal(listContacts(dir,actor(),{q:"客户",category:category.id}).rows[0].id,id);
  assert.equal(listContacts(dir,actor(),{category:randomUUID()}).matches,0);
  assert.equal(listContacts(dir,actor(),{q:"%"}).matches,0);
  assert.equal(detail(dir,admin,id).history.length,1);
});

test("linked accounts reopen the same record and directory results can render in React",()=>{
  const dir=fresh(), senId=randomUUID();
  assert.equal(linkedContactId(dir,admin,senId),undefined);
  const id=save(dir,admin,{...example,senId},{senId});
  const listing=listContacts(dir,actor(),{});
  assert.equal(Object.getPrototypeOf(listing.rows[0]),Object.prototype);
  assert.equal(listing.rows[0].contact,example.email);
  assert.equal(listing.rows[0].linked,1);
  assert.equal(JSON.stringify(listing).includes(senId),false);
  assert.equal(linkedContactId(dir,actor(),senId),id);
  save(dir,admin,{op:"archive",id,revision:"1"});
  assert.equal(linkedContactId(dir,actor(),senId),id);
  assert.equal(linkedContactId(fresh(),actor(),senId),undefined);
});

test("follow-up, conflicts, reversible archive, and transactional audit",()=>{
  const dir=fresh(), id=save(dir,admin,example);
  const note={op:"note",id,note:"Review privately",revision:"1",follow:"2099-02-28"};
  assert.throws(()=>save(dir,admin,{...note,follow:"2099-02-30"}),/date/);
  save(dir,admin,note);
  assert.throws(()=>save(dir,actor(),note),/stale/);
  assert.equal(listContacts(dir,admin,{filter:"follow"}).matches,1);
  save(dir,actor(),{op:"complete",id,revision:"2"});
  save(dir,admin,{op:"archive",id,revision:"3"});
  assert.equal(listContacts(dir,admin,{}).matches,0);
  assert.equal(listContacts(dir,admin,{filter:"archived"}).matches,1);
  assert.throws(()=>save(dir,actor(),{...note,revision:"4"}),/denied/);
  save(dir,actor(),{op:"restore",id,revision:"4"});
  const c=detail(dir,admin,id);
  assert.equal(c.history.length,5);
  assert.equal(c.contact.follow,"");
});

test("CNY quotation and reference are isolated to the selected Shenzhen customer",()=>{
  const dir=fresh(), id=save(dir,admin,example);
  const other=save(dir,admin,{...example,email:"other@example.test"});
  const quote={op:"quote",id,revision:"1",product:"Router",quantity:"2",price:"280.01",expires:"2099-01-01"};
  for(const price of ["0","-25","1.231","2e5","1,000","NaN"]) {
    assert.throws(()=>save(dir,admin,{...quote,price}),/price/);
  }
  save(dir,admin,quote);
  const q=detail(dir,admin,id).quotes[0];
  assert.equal(money(q.unit*q.quantity),"CNY 560.02");
  const change={id,revision:"2",ref:q.id};
  assert.throws(()=>save(dir,actor(),{...change,id:other,revision:"1",op:"approve"}),/denied/);
  assert.throws(()=>save(dir,actor(),{...change,op:"accept"}),/invalid/);
  for(const [i,op] of ["approve","issue","accept","order"].entries()) {
    save(dir,actor(),{...change,revision:String(i+2),op,orderRef:"SZ-123"});
  }
  assert.equal(detail(dir,admin,id).quotes[0].order_ref,"SZ-123");
  assert.equal(listContacts(dir,admin,{filter:"open"}).matches,0);
  assert.equal(detail(dir,admin,other).quotes.length,0);
});
