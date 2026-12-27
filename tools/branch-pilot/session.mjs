import { randomBytes, randomInt } from "node:crypto"
import { accounts, check, register, record, transact } from "./operations.mjs"
import { editSite } from "./website.mjs"

import { sandboxDatabase } from "./database.mjs"
import { manageLinks } from "./directory.mjs"
import { loopback } from "./loopback.mjs"
const sessions=globalThis.__senSiteSessionsV2 ??= new Map()
const store=globalThis.__senLocalMultiSiteV2 ??= sandboxDatabase()
const endpoint=loopback(process.env.SEN_DESKTOP_PREVIEW==="1")
export const {cookie, origin}=endpoint
export function local(headers){
  return process.env.SEN_LOCAL_PREVIEW==="shenzhen" && process.env.NODE_ENV==="development" &&
    headers.get("host")===endpoint.host
}
export function current(key) {
  const now=Date.now()
  for(const [id,item] of sessions)if(item.until<now)sessions.delete(id)
  const session=sessions.get(key)
  return session?{...store.read(),...session.identity}:undefined
}
export function open(){
  check(sessions.size<64)
  const key=randomBytes(24).toString("hex")
  sessions.set(key,{identity:{actor:null,actorSite:null,mail:null},until:Date.now()+8*3600000})
  return key
}
export function close(key){sessions.delete(key)}
export function guest(){return {...store.read(),actor:null,actorSite:null,mail:null}}
export async function submit(key,f){
  const work=current(key)
  check(work,"denied")
  const previous=work.revision
  const session=sessions.get(key)
  const identity=session.identity
  const view=await apply(work,f)
  check(sessions.get(key)===session&&session.identity===identity,"stale")
  if(work.revision!==previous)store.save(work,previous)
  const {actor,actorSite,mail}=work
  session.identity={actor,actorSite,mail}
  return view
}
export async function apply(work,f){
  const id=f.branch??"sz"
  check(Object.hasOwn(work.branches,id),"denied")
  if(!["mail","verify","logout"].includes(f.op))check(work.revision===Number(f.revision),"stale")
  if(f.op==="mail"){
    const email=f.email.trim().toLowerCase()
    check(Object.hasOwn(accounts,email)&&accounts[email].branches.includes(id),"denied")
    work.mail={email,site:id,code:String(randomInt(100000,1000000)),until:Date.now()+300000}
    return "login"
  }
  if(f.op==="verify"){
    const mail=work.mail
    check(mail && mail.site===id && mail.until>Date.now() && mail.code===f.code,"code")
    work.actor=mail.email
    work.actorSite=id
    work.mail=null
    if(accounts[work.actor].role==="buyer"&&!work.branches[id].clients[work.actor]){
      const client=register(work,id,work.actor)
      record(work,id,"register",client.id)
    }
    return {staff:"ops",central:"sites",editor:"website",buyer:"profile"}[accounts[work.actor].role]
  }
  if(f.op==="logout"){
    work.actor=null
    work.mail=null
    work.actorSite=null
    return "home"
  }
  if(["link","unlink"].includes(f.op)){
    manageLinks(work,f)
    return "directory"
  }
  if(["save","publish","restore","discard"].includes(f.op))await editSite(work,f)
  else transact(work,f.op==="price"?{...f,branch:f.target}:f)
  return ({add:"cart",request:"profile",accept:"profile",checkout:"profile",save:"preview"})[f.op]||f.view
}
