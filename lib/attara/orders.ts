import 'server-only';
import { revalidatePath } from 'next/cache';
import { notifyCourier } from '@/lib/orders/courier-notifications';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { customerMailer, normalizeSignInEmail } from '@/lib/auth/customer-email-code';
import { parseSteadfastTracking, staffCourierStages } from '@/lib/orders/courier-tracking';
import { rateLimit } from '@/lib/chatbot/security';
import { attaraCheckoutTarget } from './order';
import { audit, type Manager } from './access';
import { productId as isUuid } from './product-edit';

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status = 400) => json({error}, status);
const missing = () => fail('Order unavailable.', 404);
const dbOf = createSupabaseAdminClient;

async function documents(id: string) {
  const {data,error} = await dbOf().from('sale_documents').select('id,document_number,document_type')
    .eq('order_id',id).eq('status','generated').in('document_type',['invoice','delivery_challan']);
  if(error) throw error;
  return data;
}

export async function panelOrders(query: URLSearchParams) {
  const db = dbOf(), id = query.get('orders');
  if(!id) {
    const {data,error} = await db.rpc('attara_orders_page',{
      term:(query.get('q')||'').trim().slice(0,100), category:(query.get('filter')||'').slice(0,20),
      start_at:Math.min(10000000,Math.max(0,Math.trunc(Number(query.get('offset'))||0))),
    });
    if(error) throw error;
    return json(data);
  }
  if(!isUuid(id)) return missing();
  const {data:sale,error} = await db.from('attara_order_book').select('*').eq('order_id',id).maybeSingle();
  if(error) throw error;
  if(!sale) return missing();
  const [items,events,history,ledger,docs,mail] = await Promise.all([
    db.from('sales_order_items').select('product_name_snapshot,sku_snapshot,quantity,unit_price,line_total').eq('order_id',id),
    db.from('order_courier_events').select('stage,location,recorded_at').eq('order_id',id).order('id',{ascending:false}),
    db.from('attara_withdrawals').select('request_no,amount,state,requested_at,approved_at,closed_at,note,requested_by')
      .eq('order_id',id).order('request_no',{ascending:false}),
    db.from('attara_cashbook').select('kind,entered_at,amount').eq('order_id',id).order('entered_at'),
    sale.status==='cancelled' ? [] : documents(id),
    db.from('attara_audit').select('recorded_at').eq('operation','order.email').eq('target',id)
      .order('recorded_at',{ascending:false}).limit(1).maybeSingle(),
  ]);
  if(items.error||events.error||history.error||ledger.error||mail.error) throw Error('Cannot load order details');
  const editors = [...new Set(history.data.map(h=>h.requested_by))];
  const people = editors.length ? await db.from('attara_editors').select('id,email').in('id',editors) : null;
  const requests = history.data.map(({requested_by,...entry})=>({...entry,
    applicant:people?.data?.find(person=>person.id===requested_by)?.email || 'Former brand admin'}));
  const {customer_profile_id:customerId,...order}=sale;
  if(!customerId) return missing();
  if (order.legacy) { order.fee=null; order.net=null; }
  return json({order,items:items.data,events:events.data,requests,ledger:ledger.data,docs,lastEmail:mail.data?.recorded_at});
}

// Only send authenticated links to the order owner's verified address. The
// editor cannot set a recipient, URL, subject or arbitrary message.
async function emailOrder(actor: Manager, id: string) {
  const db=dbOf(), target=attaraCheckoutTarget();
  const {data:sale,error} = await db.from('attara_order_book').select('customer_profile_id,order_number,seller,email')
    .eq('order_id',id).eq('valid',true).maybeSingle();
  if(error) throw error;
  if(!target || !sale) return missing();
  const {data:{user}}=await db.auth.admin.getUserById(sale.customer_profile_id);
  const address=normalizeSignInEmail(user?.email);
  if(!user?.email_confirmed_at || !address || address!==normalizeSignInEmail(sale.email))
    return fail('The verified account email does not match this order.');
  const docs=await documents(id);
  if(!docs.length) return missing();
  if(!rateLimit(['attara-mail:'+id,'attara-recipient:'+user.id],3,600000))
    return fail('Please wait before sending another copy.',429);
  const base=target.origin+'/account/orders/'+id;
  const links=docs.map(d=>d.document_number+'\n'+base+'/purchase-documents/'+d.document_type+'/'+d.id);
  try {
    const {from,transport}=customerMailer();
    await transport.sendMail({from,to:{name:'',address},subject:'Al Attara · Order '+sale.order_number,
      text:[sale.seller.company,'Your EPS payment was confirmed. Sign in with this email to view your order and documents.',
        base,...links,sale.seller.phone+' · '+sale.seller.email].join('\n\n')});
  } catch { return fail('Email could not be sent. Please try again.',503); }
  await audit(actor,'order.email',id);
  return json({ok:true});
}

export async function handleOrderAction(actor: Manager, form: FormData) {
  const field=(name:string)=>String(form.get(name)??'').trim();
  const id=field('id'), operation=field('operation'), request=field('request'), memo=field('memo');
  if(!isUuid(id) || (request && !isUuid(request))) return missing();
  if(operation==='email') return emailOrder(actor,id);
  if(!['request','approve','reject','paid','courier'].includes(operation)) return fail('Unknown order action.');
  if(actor.editor_id && !['request','courier'].includes(operation)) return fail('Super admin required.',403);
  if(memo.length>200) return fail('Shorten the note to 200 characters.');
  const stage=field('stage'), tracking=parseSteadfastTracking(field('tracking')), consignment=field('consignment');
  if(operation==='courier') {
    if(!stage && !tracking) return fail('Enter a Steadfast code or tracking link.');
    if(stage && stage!=='handed_off' && !staffCourierStages.some(s=>s===stage)) return fail('Unknown delivery status.');
    if(consignment && !/^\d{1,24}$/.test(consignment)) return fail('Check the consignment number.');
  }
  const {error}=await dbOf().rpc('attara_order_action',{
    owner_key:actor.owner_id,editor_key:actor.editor_id,order_key:id,operation,request_key:request||null,
    memo:memo||null,code:tracking?.code||null,path:tracking?.path||null,consignment:consignment||null,stage:stage||null,
  });
  if(error?.code==='42501') return fail('This action is unavailable for your account.',403);
  if(error?.code==='22023') return fail(error.message,409);
  if(error) return fail('Could not update this order. Refresh and try again.',409);
  if(operation==='courier') {
    revalidatePath('/account/orders/'+id);
    revalidatePath('/account/orders');
    revalidatePath('/admin/orders/'+id);
    const {data}=await dbOf().from('attara_order_book').select('customer_profile_id').eq('order_id',id).maybeSingle();
    if(data) notifyCourier(data.customer_profile_id);
  }
  return json({ok:true});
}
