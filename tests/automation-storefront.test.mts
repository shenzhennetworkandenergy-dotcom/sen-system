import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { seal, unseal, validIntent, type Intent } from "../lib/orders/automation.ts";
import { safeEpsProductResume } from "../lib/orders/eps-product-checkout.ts";
import { readWebsiteContent, parseWebsiteForm } from "../lib/public-website/content.ts";

const intent: Intent = {
  id:randomUUID(), purpose:"cart", expires:Date.now()+60000, lines:[[randomUUID(),1,10,"BDT"]],
};
test("Automation handoff expires and is bound to the exact review",()=>{
  const key=randomUUID();
  const encoded=seal(intent,key);
  assert.deepEqual(unseal(encoded,intent.id,key),intent);
  assert.equal(unseal(encoded,randomUUID(),key),null);
  assert.equal(unseal(encoded+"x",intent.id,key),null);
  assert.equal(unseal(seal({...intent,expires:Date.now()-1},key),intent.id,key),null);
  const resume="/checkout/automation?request="+intent.id;
  assert.equal(safeEpsProductResume(resume),resume);
  assert.equal(safeEpsProductResume(resume+"&extra=1"),null);
});
test("Selection rejects duplicates, oversized quantities and inconsistent currency",()=>{
  const [line]=intent.lines;
  assert.ok(!validIntent({...intent,lines:[line,line]}));
  assert.ok(!validIntent({...intent,lines:[[line[0],100,1,"BDT"]]}));
  assert.ok(!validIntent({...intent,lines:[[line[0],1.1,1,"BDT"]]}));
  assert.ok(!validIntent({...intent,lines:[[line[0],1,1,"USD"]]}));
  assert.ok(validIntent({...intent,purpose:"quote",lines:[[line[0],300,0,"BDT"]]}));
  assert.ok(!validIntent({...intent,purpose:"quote",lines:[line,[randomUUID(),3,10,"USD"]]}));
});
test("Public Website controls copy and availability only",()=>{
  const site=readWebsiteContent("automation",{title:"জরুরি",storeStatus:"paused",items:["foreign"],logo:"https://example.com/photo"});
  assert.equal(site.title,"জরুরি");
  assert.equal(site.storeStatus,"paused");
  assert.ok(!("items" in site));
  assert.equal(site.logo,undefined);
  const form=new FormData();
  for(const [name,value] of Object.entries(site))if(typeof value==="string")form.set(name,value);
  assert.ok(parseWebsiteForm("automation",form).content);
  form.set("storeStatus","unknown");
  assert.ok(parseWebsiteForm("automation",form).error);
});
