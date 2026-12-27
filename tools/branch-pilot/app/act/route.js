import { NextResponse } from "next/server"
import { submit, close, cookie, current, local, open } from "../../session.mjs"
export const dynamic="force-dynamic"
export async function POST(request){
  if(!local(request.headers) || request.headers.get("origin")!=="http://127.0.0.1:46180"
    || !(Number(request.headers.get("content-length"))<=6000000))return new Response(null,{status:403})
  const form=Object.fromEntries(await request.formData())
  const url=new URL("http://127.0.0.1:46180/")
  const set=(key,value)=>url.searchParams.set(key,String(value).slice(0,45))
  for(const key of ["lang","branch","locale","view","kind"])if(form[key])set(key,form[key])
  let key=request.cookies.get(cookie)?.value
  if(form.op==="reset"){close(key);return NextResponse.redirect(new URL("/",url),303)}
  if(!current(key)){
    if(form.op!=="mail")return NextResponse.redirect(new URL("/?view=login",url),303)
    key=open()
  }
  try{
    set("view",await submit(key,form))
    if(form.op==="price")set("id",form.id)
    if(form.op==="logout"&&!current(key).branches[form.branch]?.active)set("branch","sz")
    set("done",form.op)
  }catch(e){
    set("error",["invalid","denied","stock","amount","expired","price","image","code","duplicate","stale","different"].includes(e.message)?e.message:"invalid")
  }
  const response=NextResponse.redirect(url,303)
  response.cookies.set(cookie,key,{httpOnly:true,sameSite:"strict",path:"/"})
  return response
}
