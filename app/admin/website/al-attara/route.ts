import { requireProfile } from '@/lib/auth/session';
import { brandOrigin, canManage, issue } from '@/lib/attara/access';

export async function POST(req:Request){
  const origin=req.headers.get('origin');
  if(!origin || new URL(origin).host!==req.headers.get('host'))return new Response(null,{status:403});
  const {profile}=await requireProfile(['admin']);
  if(!await canManage(profile))return new Response(null,{status:403});
  const ticket=await issue({owner_id:profile.id,editor_id:null},true);
  // Fragment is consumed once in the storefront and never appears in HTTP logs.
  const key=new URL(req.url).searchParams.get('section');
  const section=key && ['appearance','orders','withdrawals'].includes(key)?'?section='+key:'';
  return new Response(null,{status:303,headers:{Location:brandOrigin()+'/manage'+section+'#ticket='+ticket,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}
