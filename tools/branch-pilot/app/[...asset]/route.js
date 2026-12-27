import fs from "node:fs/promises"
import path from "node:path"
import { local } from "../../session.mjs"

export async function GET(request,context) {
  const file=(await context.params).asset.join("/")
  if(!local(request.headers)||! /^(?:website\/(?:categories\/)?|brand\/|waqia\/assets\/)[a-z0-9-]+\.(?:webp|jpg|png|woff2)$/.test(file))
    return new Response(null,{status:404})
  try {
    const bytes=await fs.readFile(path.resolve(process.cwd(),"../../public",file))
    const mime={webp:"image/webp",jpg:"image/jpeg",png:"image/png",woff2:"font/woff2"}
    return new Response(bytes,{headers:{"Content-Type":mime[file.split(".").pop()],"Cache-Control":"private, max-age=3600"}})
  }catch{return new Response(null,{status:404})}
}
