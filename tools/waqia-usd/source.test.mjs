import { test } from "node:test";
import assert from "node:assert/strict";
import { publicLinks, published } from "./source.mjs";

const entry=(id,name)=>({id,title:{en:name},subtitle:{en:"Overview"},image:"ignore.jpg"});
const rows=[entry("b","B & C"),entry("a","Alpha")];
const links=publicLinks('<nav aria-label="Product categories"><a href="/products?category=alpha"><span>Alpha</span></a><a class="link" href="/products?category=bc"><span>B &amp; C</span></a></nav>');
test("Uses SEN order and joins by category instead of array position",()=>{
 const result=published(rows,[],links);
 assert.deepEqual(result.map(c=>c.slug),["bc","alpha"]);
 assert.ok(result.every(c=>!("image" in c)));
 assert.deepEqual(published([entry("a","Renamed")],result),[{slug:"alpha",id:"a",name:"Renamed",tagline:"Overview"}]);
});
test("New or empty categories need no matching product or image",()=>{
 const list=published(Array.from({length:31},(_,i)=>entry("id-"+i,"Category "+i)));
 assert.equal(list.length,31);assert.equal(list.at(-1).slug,"category-id-30");
 assert.deepEqual(published([],list),[]);
});
test("Reject invalid data and ambiguous category IDs",()=>{
 assert.throws(()=>published(null));
 assert.throws(()=>published([...rows,...rows]));
 assert.throws(()=>published([entry("<test>","Example")]));
});
