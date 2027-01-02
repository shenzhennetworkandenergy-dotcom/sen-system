import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {change,fresh,editable,publication,prepareImage,readSlideRequest} from "../../lib/waqia-usd/state.mjs";
import {defaults,scene} from "../../public/waqia-usd/options.mjs";

const a={id:"a",slug:"industrial-automation",name:"Industrial Automation",tagline:"Factory control"};
const b={id:"b",slug:"energy",name:"Energy"};
const list=[a,b];
const act=(state,action,draft={},revision=state.revision)=>change(list,state,{id:a.id,revision,action,draft});
const save=(draft)=>act(fresh(),"save",{...defaults,...draft});
test("only a selected publication appears, even after reordering, renaming or removal",async()=>{
  const draft=await save({seconds:5,cycles:2,title:"Controls",model:"energy",privateField:"strip"});
  const data=new Map([[a.id,draft]]);
  assert.equal(publication(list,data)[0].settings,undefined);
  const current=await act(draft,"publish");
  data.set(a.id,current);
  const [first,second]=publication([b,{...a,name:"Factory"}],data);
  assert.equal(first.settings,undefined);
  assert.equal(second.name,"Factory");
  assert.equal(second.settings.privateField,undefined);
  assert.equal(scene(second).heading,"Controls");
  assert.equal(scene(second).model,"energy");
  assert.equal(scene(first).seconds,8);
  assert.deepEqual(publication([b],data),[first]);
  const restored=await act(current,"restore");
  assert.equal(restored.published,null);
  assert.equal(editable(a,restored).changed,false);
  assert.equal(scene({slug:"new-line",name:"New line"}).seconds,8);
});
test("per-category revisions reject stale changes, missing ids and unknown actions",async()=>{
  const s=await save({seconds:7});
  await assert.rejects(act(s,"publish",{},0),{status:409});
  await assert.rejects(change([b],s,{action:"publish",id:"a",revision:1}),{status:404});
  await assert.rejects(act(s,"overwrite"),{status:400});
  await assert.rejects(act(s,"restore"),{status:400});
  assert.equal((await act(s,"discard")).draft,null);
});
test("invalid settings never enter a draft",async()=>{
  for(const invalid of [{seconds:1},{seconds:61},{seconds:4.2},{cycles:0},{cycles:4},{model:"__proto__"},{mode:"html"},{mode:"image"},{details:"<img>"},{title:"中文"},{summary:"বাংলা"},{label:"a".repeat(25)},{image:"https://www.sen.com.bd"},{image:"data:image/webp;base64,ZmFrZQ=="}]){
    await assert.rejects(save(invalid),{status:400});
  }
});
test("images are validated, stripped from model-only publications and never leak from drafts",async()=>{
  await assert.rejects(prepareImage(Buffer.from("<svg/>")),{status:400});
  const image=await prepareImage(readFileSync(new URL("../../public/waqia/assets/industrial-automation.webp",import.meta.url)));
  const draft=await save({mode:"both",image});
  const current=await act(draft,"publish");
  const pending=await act(current,"save",{...draft.draft,mode:"model"});
  const map=new Map([[a.id,pending]]);
  assert.equal(publication(list,map)[0].settings.image,image);
  map.set(a.id,await act(pending,"publish"));
  assert.equal(publication(list,map)[0].settings.image,"");
  assert.ok(!JSON.stringify(publication(list,map)).includes("base64"));
  assert.equal((await act(map.get(a.id),"restore")).published.image,image);
});
test("upload and edit requests are bounded and require a recognized editor header",async()=>{
  const req=(kind,body)=>new Request("http://localhost",{method:"POST",headers:{"x-waqia-usd":kind},body});
  await assert.rejects(readSlideRequest(req("","{}")),{status:403});
  await assert.rejects(readSlideRequest(req("edit","invalid")),{status:400});
  await assert.rejects(readSlideRequest(req("edit","a".repeat(410001))),{status:413});
  await assert.rejects(readSlideRequest(req("image",new Uint8Array(4000001))),{status:413});
});
