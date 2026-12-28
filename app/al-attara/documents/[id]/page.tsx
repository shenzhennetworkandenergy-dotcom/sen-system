import {notFound} from 'next/navigation';
import {manager} from '@/lib/attara/access';
import {productId as isUuid} from '@/lib/attara/product-edit';
import {createSupabaseAdminClient} from '@/lib/supabase/admin';
import {AttaraDocument} from '@/components/sales/AttaraDocument';

export const dynamic='force-dynamic';

export default async function PanelDocument({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!isUuid(id) || !await manager()) notFound();
  const db=createSupabaseAdminClient();
  const {data:doc}=await db.from('sale_documents')
    .select('order_id,document_number,document_type,created_at,status,snapshot')
    .eq('id',id).eq('status','generated').in('document_type',['invoice','delivery_challan']).maybeSingle();
  if(!doc) notFound();
  const {data:order}=await db.from('attara_order_book').select('seller,customer_profile_id')
    .eq('order_id',doc.order_id).neq('status','cancelled').maybeSingle();
  if(!order || doc.snapshot.order.customer_profile_id!==order.customer_profile_id) notFound();
  return <AttaraDocument doc={doc} seller={order.seller}/>;
}
