import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { centralOrigin, hqActor, uuid, type Session } from "./shenzhen-scope";
import { productionDirectory } from "./shenzhen-db.mjs";

export { customerPath } from "./shenzhen-scope";

export async function showShenzhen(session:Session) {
  if (!hqActor(session) || process.env.SEN_SHENZHEN_CUSTOMERS!=="central-admin") return false;
  return Boolean(centralOrigin((await headers()).get("host"),process.env));
}

export async function shenzhenContext() {
  const origin=centralOrigin((await headers()).get("host"),process.env);
  if (!origin) notFound();
  const session=await requireProfile(["admin"]);
  if (!hqActor(session)) notFound();
  const local=process.env.NODE_ENV==="development";
  const directory=local ? process.env.SEN_SHENZHEN_TEST_DIR! : productionDirectory;
  return {session,origin,directory,local};
}

// Resolve only the exact profile chosen from Users, never infer membership by email/country.
export async function selectedCustomer(id:string) {
  await shenzhenContext();
  if (!uuid.test(id)) return null;
  const {data,error}=await createSupabaseAdminClient().from("profiles")
    .select("id,full_name,company_name,email,phone").eq("id",id).eq("role","customer")
    .eq("status","active").is("archived_at",null).maybeSingle();
  if (error) throw Error("SEN customer unavailable");
  if (!data || data.id!==id) return null;
  return {id,name:String(data.full_name||""),company:String(data.company_name||""),
    email:String(data.email||""),phone:String(data.phone||"")};
}

export async function businessOptions():Promise<{id:string; name:string}[]> {
  await shenzhenContext();
  const {data,error}=await createSupabaseAdminClient().from("business_categories")
    .select("id,name").eq("is_active",true).is("archived_at",null).order("sort_order");
  if (error) throw Error("Business categories unavailable");
  return (data??[]).filter(item=>uuid.test(item.id)).map(item=>({id:item.id,name:item.name}));
}
