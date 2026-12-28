import 'server-only';
import { cookies, headers } from 'next/headers';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createLoginClient } from '@/lib/auth/portal-session';
import type { Profile } from '@/lib/auth/session';

export function brandOrigin() {
  const configured = process.env.AL_ATTARA_ORIGIN;
  if (configured === 'https://alattara.sen.com.bd') return configured;
  if (process.env.NODE_ENV !== 'production' && configured === 'http://127.0.0.1:4317') return configured;
  return null;
}
export async function brandRequest() {
  const url = brandOrigin();
  if(!url)return false;
  const h=await headers(),brand=new URL(url).host;
  // Next's internal follow-up after a server action uses the backend host.
  return h.get('host')===brand || (h.get('x-forwarded-host')===brand && h.get('origin')===url);
}
export async function category() {
  const {data,error} = await createSupabaseAdminClient().from('business_categories')
    .select('id,slug').ilike('name','Fragrances & Perfumery').eq('is_active',true).is('archived_at',null).single();
  if(error || !data) throw Error('Fragrances category unavailable');
  return data;
}
export async function classifyCustomer(id:string) {
  const db = createSupabaseAdminClient();
  const { data } = await db.from('customer_business_categories').select('id')
    .ilike('name','Fragrances & Perfumery').eq('is_active',true).single();
  if(!data) { console.error('Attara customer category unavailable'); return false; }
  const {error} = await db.from('customer_business_category_assignments')
    .upsert({customer_profile_id:id,customer_business_category_id:data.id},
      {onConflict:'customer_profile_id,customer_business_category_id',ignoreDuplicates:true});
  if(error) console.error('Attara customer category update failed',error.code);
  return !error;
}
export async function ownerAllowed(id:string) {
  const db = createSupabaseAdminClient();
  const [{data:owner},{data:account}] = await Promise.all([
    db.from('attara_owners').select('profile_id').eq('profile_id',id).maybeSingle(),
    db.from('profiles').select('id').eq('id',id).eq('role','admin').eq('status','active').is('archived_at',null).maybeSingle(),
  ]);
  return !!owner && !!account;
}
export async function canManage(profile:Profile|null) {
  return !!brandOrigin() && profile?.role==='admin' && profile.accountRole==='admin' && profile.status==='active'
    && !profile.archived_at && await ownerAllowed(profile.id);
}
export type Manager = {owner_id:string;editor_id:string|null};
const cookieName='attara-panel';
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export async function issue(actor:Manager,ticket=false) {
  const token=randomBytes(32).toString('hex');
  const ttl=ticket?60:8*60*60;
  const db=createSupabaseAdminClient();
  await db.from('attara_sessions').delete().lt('expires_at',new Date().toISOString());
  const {error}=await db.from('attara_sessions').insert({...actor,digest:digest(token),ticket,expires_at:new Date(Date.now()+ttl*1000).toISOString()});
  if(error) throw Error('Session unavailable');
  if(!ticket) (await cookies()).set(cookieName,token,{path:'/',maxAge:ttl,httpOnly:true,sameSite:'lax',secure:brandOrigin()?.startsWith('https:')});
  return token;
}
export async function exitPanel() {
  const jar=await cookies(), token=jar.get(cookieName)?.value;
  if(token) await createSupabaseAdminClient().from('attara_sessions').delete().eq('digest',digest(token));
  jar.delete(cookieName);
}
export async function manager(ticket?:string):Promise<Manager|null> {
  if(!await brandRequest()) return null;
  const token=ticket??(await cookies()).get(cookieName)?.value;
  if(!token || !/^[0-9a-f]{64}$/.test(token))return null;
  const table=createSupabaseAdminClient().from('attara_sessions');
  const fields='owner_id,editor_id';
  const now=new Date().toISOString();
  const {data}=ticket
    ? await table.delete().eq('digest',digest(token)).eq('ticket',true).gt('expires_at',now).select(fields).maybeSingle()
    : await table.select(fields).eq('digest',digest(token)).eq('ticket',false).gt('expires_at',now).maybeSingle();
  if(!data || !await ownerAllowed(data.owner_id)) return null;
  return {owner_id:data.owner_id,editor_id:data.editor_id};
}
export async function passHash(value:string,salt=randomBytes(16).toString('hex')) {
  const key=await new Promise<Buffer>((resolve,reject)=>scrypt(value,salt,64,{N:32768,maxmem:64*1024*1024},
    (err,buf)=>err?reject(err):resolve(buf)));
  return salt+'.'+key.toString('hex');
}
async function ownerForEmail(email:string) {
  const {data}=await createSupabaseAdminClient().from('profiles').select('id')
    .eq('email',email).eq('role','admin').eq('status','active').is('archived_at',null).maybeSingle();
  return data && await ownerAllowed(data.id) ? data.id : null;
}

// Only selects the form. A matching staff email is never enough to open the panel.
export async function hasPanelLogin(email:string,staffRole:string|null) {
  const {data,error}=await createSupabaseAdminClient().from('attara_editors')
    .select('id').eq('email',email).maybeSingle();
  if(error)throw error;
  return !!data || (staffRole==='admin' && !!await ownerForEmail(email));
}

export async function signInPanel(email:string,password:string) {
  const {data}=await createSupabaseAdminClient().from('attara_editors')
    .select('id,owner_id,password_hash').eq('email',email).maybeSingle();
  const hash=await passHash(password,data?.password_hash.split('.')[0]);
  if(data && timingSafeEqual(Buffer.from(hash),Buffer.from(data.password_hash))){
    if(!await ownerAllowed(data.owner_id))return false;
    await exitPanel();
    await issue({owner_id:data.owner_id,editor_id:data.id});
    return true;
  }
  // Owners must authenticate as the exact granted profile. Keep SEN tokens off the brand domain.
  const owner=await ownerForEmail(email);
  if(!owner)return false;
  const {auth}=createLoginClient();
  const {data:login,error}=await auth.signInWithPassword({email,password});
  if(error || !login.session)return false;
  try {
    if(login.user.id!==owner || !await ownerAllowed(owner))return false;
  } finally {
    await auth.signOut({scope:'local'});
  }
  await exitPanel();
  await issue({owner_id:owner,editor_id:null});
  return true;
}
export async function audit(actor:Manager,operation:string,target:string) {
  const {error}=await createSupabaseAdminClient().from('attara_audit').insert({...actor,operation,target});
  if(error)console.error('Attara audit failed',error.code);
}

// Link only published sibling SKUs returned by the same catalogue.
export async function fragranceSizes(product:{sku:string;business_category_id:string|null;brand_id:string|null}){
  const match=/^(SEN-AL-ATTARA-(?!COMBO-PACK-)[A-Z0-9-]+)-(50|30|15|10)-ML$/.exec(product.sku)
  if(!match||!product.business_category_id||!product.brand_id)return []
  const sizes=[50,30,15,10]
  const keys=sizes.map(ml=>match[1]+'-'+ml+'-ML')
  const {data}=await createSupabaseAdminClient().from('products').select('sku,slug')
    .eq('business_category_id',product.business_category_id).eq('brand_id',product.brand_id)
    .eq('status','active').eq('public_catalogue_visible',true).in('sku',keys)
  return keys.flatMap((sku,index)=>{
    const sibling=data?.find(row=>row.sku===sku)
    return sibling?[{slug:sibling.slug,ml:sizes[index]}]:[]
  })
}
