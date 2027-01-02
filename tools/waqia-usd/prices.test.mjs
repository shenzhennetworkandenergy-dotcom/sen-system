import { test } from "node:test";
import assert from "node:assert/strict";
import { readPrices, priceSheet } from "./prices.mjs";
const items=[{id:"abc",name:'Model 4", 3.0 GHz'},{id:"def",name:"=Formula"}];
const ids = new Set(items.map(i=>i.id));
const content=priceSheet(items);
const template=content.split("\r\n")[0]+"\r\n";
test("blank cells remain unpriced and spreadsheet formula prefixes are escaped",()=>{
  assert.equal(readPrices(content,ids).size,0);
  assert.ok(content.includes("'=Formula"));
});
test("model punctuation and comma or semicolon separators preserve cents and identity",()=>{
  const withPrice=content.replace(',""\r\n',',"125.09"\r\n');
  assert.deepEqual([...readPrices(withPrice,ids)],[["abc",12509]]);
  assert.deepEqual([...readPrices(template.replaceAll(",",";")+'def;Name;0.01',ids)],[["def",1]]);
});
test("reject bad, duplicate or unknown rows as a batch",()=>{
  for(const row of ["abc,Item,1.111","abc,Item,-12","abc,Item,0","abc,Item,$12","abc,Item,1e2","abc,Name,1\nabc,Name,2","new,Name,30","def,Name","abc,Name,1,2"]) {
    assert.throws(()=>readPrices(template+row,ids));
  }
});
