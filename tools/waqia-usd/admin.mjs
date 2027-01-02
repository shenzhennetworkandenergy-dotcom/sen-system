import {createServer} from "node:http";
import {existsSync, readFileSync, writeFileSync, renameSync} from "node:fs";
import {join} from "node:path";
import {editorHtml,editorPolicy} from "../../lib/waqia-usd/editor.mjs";
import {change,editable,fresh,publication,readSlideRequest,prepareImage,SlideError} from "../../lib/waqia-usd/state.mjs";

const publicFiles=["options.mjs","studio.mjs","models.mjs","art.css","vendor/three.module.min.js",
  "vendor/three.core.min.js","vendor/RoomEnvironment.mjs","vendor/RoundedBoxGeometry.mjs"];
export function slideFiles(media,admin=false){
  const files=new Map(publicFiles.map(f=>["/waqia-usd/"+f,join(media,"waqia-usd",f)]));
  if(admin)for(const f of ["waqia-usd/editor.mjs","waqia-usd/editor.css","brand/sen-official-logo.png","waqia/assets/manrope-latin.woff2"])files.set("/"+f,join(media,f));
  return files;
}
export function localStore(path){
  const states=()=>new Map(existsSync(path)?JSON.parse(readFileSync(path,"utf8")):[]);
  return {
    published:({list,lastGood})=>({list:publication(list,states()),lastGood}),
    edit:list=>{
      const all=states();
      return {list:list.map(c=>editable(c,all.get(c.id)))};
    },
    async update(list,input){
      const next=await change(list,states().get(input.id)??fresh(),input);
      // Keep the read/check/replace sequence synchronous inside this loopback process.
      const current=states();
      if((current.get(input.id)?.revision??0)!==input.revision)throw new SlideError("This slide changed. Reload before editing.",409);
      current.set(input.id,next);
      writeFileSync(path+".tmp",JSON.stringify([...current]));
      renameSync(path+".tmp",path);
      return editable(list.find(c=>c.id===input.id),next);
    }
  };
}
export function serveEditor({media,types,store,categories,port}){
  const files=slideFiles(media,true);
  files.set("/favicon.ico",join(media,"brand/sen-official-logo.png"));
  const host="127.0.0.1",origin="http://"+host+":"+port;
  const route="/admin/website/waqia-usd";
  return createServer(async(req,res)=>{
    const send=(status,type,body)=>{
      res.writeHead(status,{"Content-Type":type,"X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
        "Cache-Control":"private, no-store","Content-Security-Policy":editorPolicy,"X-Frame-Options":"DENY"});
      res.end(req.method==="HEAD"?undefined:body);
    };
    const json=(data,status=200)=>send(status,"application/json",JSON.stringify(data));
    if(req.headers.host!==host+":"+port)return json({error:"Loopback only"},403);
    const url=req.url.split("?")[0];
    try{
      if(req.method==="POST"){
        if(url!=="/api/waqia-usd/manage"||req.headers.origin!==origin)return json({error:"Open the local editor."},403);
        const input=await readSlideRequest({headers:new Headers(req.headers),body:req});
        if(Buffer.isBuffer(input))return json({image:await prepareImage(input)});
        return json(await store.update((await categories()).list,input));
      }
      if(!["GET","HEAD"].includes(req.method))return send(405,"text/plain","Unsupported method");
      if(url===route)return send(200,types.html,editorHtml(true).replace("127.0.0.1:46455","127.0.0.1:"+(port-1)));
      if(url==="/admin/website")return send(200,types.html,`<!doctype html><html lang="en"><head><title>SEN · Public Website</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/waqia-usd/editor.css"></head><body><header><div class="wrap bar"><img class="logo" alt="SEN" src="/brand/sen-official-logo.png"><b>Public Website</b><span class="space"></span><span class="local">Local preview</span></div></header><main class="wrap"><div class="heading"><div><h1>Public Website</h1><p>This local review includes only the Waqia USD editor.</p></div></div><a href="${route}">Waqia USD · Category slides</a></main></body></html>`);
      if(url==="/api/waqia-usd/manage")return json(store.edit((await categories()).list));
      const file=files.get(url);
      if(!file)return send(404,"text/plain","Not found");
      return send(200,types[file.split(".").pop()],readFileSync(file));
    }catch(error){
      if(error instanceof SlideError)return json({error:error.message},error.status);
      return json({error:"Local slide data unavailable. Please retry."},503);
    }
  }).listen(port,host,()=>console.log("Local editor "+origin+route));
}
