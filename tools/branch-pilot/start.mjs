import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { existsSync } from "node:fs"
import { loopback } from "./loopback.mjs"

const dir=fileURLToPath(new URL(".",import.meta.url))
if(process.argv[2]!=="--local")throw Error("Preview is disabled. Pass --local to start on loopback.")
for(const file of [".env",".env.local",".env.development",".env.development.local"]){
  if(existsSync(dir+file))throw Error("Remove environment files from the isolated preview directory.")
}
const env={NEXT_TELEMETRY_DISABLED:"1",SEN_LOCAL_PREVIEW:"shenzhen",NODE_ENV:"development"}
const desktop=process.argv[3]==="--desktop"
if(desktop)env.SEN_DESKTOP_PREVIEW="1"
const {port}=loopback(desktop)
for(const k of ["Path","SystemRoot","USERPROFILE","LOCALAPPDATA","HOME","TEMP","TMP","COMSPEC","PATHEXT","APPDATA"])
  if(process.env[k])env[k]=process.env[k]
const next=fileURLToPath(new URL("../../node_modules/next/dist/bin/next",import.meta.url))
const child=spawn(process.execPath,[next,"dev","--webpack","-H","127.0.0.1","-p",port],{
  cwd:dir,env,stdio:"inherit",windowsHide:true
})
child.once("exit",code=>{process.exitCode=code??1})
