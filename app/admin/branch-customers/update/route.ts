import { productionPortal, workspace } from "@/lib/waqia/runtime.mjs";
import { NextResponse } from "next/server";
import { centralOrigin, customerPath, uuid, type Fields } from "@/lib/customers/shenzhen-scope";
import { businessOptions, selectedCustomer, shenzhenContext } from "@/lib/customers/shenzhen-server";
import { listContacts, RegisterError, save } from "@/lib/customers/shenzhen-register";

export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const reject=(status:number)=>new Response(null,{status,headers});
const common=["op","id","revision"];
const contact=["name","email","phone","company","category"];
const fieldsFor:Record<string,string[]>={
  search:["op","q","filter","category","page"],
  create:["op",...contact,"senId"],
  contact:[...common,...contact],note:[...common,"note","follow"],
  complete:common,archive:common,restore:common,
  quote:[...common,"product","price","quantity","expires"],
  approve:[...common,"ref"],reject:[...common,"ref"],issue:[...common,"ref"],
  accept:[...common,"ref"],decline:[...common,"ref"],order:[...common,"ref","orderRef"],
};

export async function POST(request:Request) {
  const h=request.headers;
  const origin=centralOrigin(h.get("host"),process.env);
  if (!origin) return reject(404);
  if (h.get("origin")!==origin || h.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded" ||
      (h.has("sec-fetch-site") && h.get("sec-fetch-site")!=="same-origin")) return reject(403);
  const length=Number(h.get("content-length"));
  if (!Number.isSafeInteger(length) || length<1 || length>20000) return reject(413);
  const ctx=await shenzhenContext();
  const {session}=ctx;
  const portal=new URL(request.url).searchParams.get("portal")==="1";
  if(portal && !productionPortal(process.env)) return reject(404);
  const directory=portal?workspace():ctx.directory;
  const form:Fields=Object.create(null);
  for (const [field,value] of new URLSearchParams(await request.text())) {
    if (Object.hasOwn(form,field)) return reject(400);
    form[field]=value;
  }
  if (!Object.hasOwn(fieldsFor,form.op) || Object.keys(form).some(key=>!fieldsFor[form.op].includes(key))) return reject(400);
  if(portal && (form.op==="create" || form.senId)) return reject(400);
  const back=new URL(customerPath,origin);
  if(portal) back.searchParams.set("portal","1");
  if (form.id && uuid.test(form.id)) back.searchParams.set("id",form.id);
  try {
    if (form.op==="search") return NextResponse.json(listContacts(directory,session,form),{headers});
    const selection=form.senId?await selectedCustomer(form.senId):null;
    if (form.senId && !selection) return reject(404);
    const category=form.category?(await businessOptions()).find(b=>b.id===form.category):undefined;
    const id=save(directory,session,form,{senId:selection?.id,category});
    back.searchParams.set("id",id);
    back.searchParams.set("saved",form.op);
  } catch(error) {
    const code=error instanceof RegisterError?error.message:"unavailable";
    if (form.op==="search") return reject(code==="unavailable"?503:400);
    if (code==="denied") return reject(404);
    if (form.op==="create") {
      back.searchParams.set("new","1");
      if (form.senId && uuid.test(form.senId)) back.searchParams.set("sen",form.senId);
    }
    back.searchParams.set("error",code);
  }
  return NextResponse.redirect(back,{status:303,headers});
}
