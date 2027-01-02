import {createServer,request} from "node:http";
import {usdDestination} from "../../lib/waqia-usd/site.mjs";

// Exercise the public host's actual routing against the local SEN server.
export function previewStore(port,appPort){
  const host="127.0.0.1";
  createServer((req,res)=>{
    const path=req.url.split("?")[0];
    if(req.headers.host!==host+":"+port||!usdDestination(path,req.method)){
      res.writeHead(404);res.end();return;
    }
    const headers={host:"waqia.sen.com.bd"};
    if(req.headers["if-none-match"])headers["if-none-match"]=req.headers["if-none-match"];
    const proxy=request({host,port:appPort,path:req.url,method:req.method,headers},r=>{
      res.writeHead(r.statusCode,{...r.headers,"X-Robots-Tag":"noindex, nofollow"});r.pipe(res);
    });
    proxy.on("error",()=>{res.writeHead(503);res.end("Local site is starting. Refresh in a few seconds.")});
    proxy.end();
  }).listen(port,host,()=>console.log("Read-only storefront http://"+host+":"+port));
}
