import 'server-only'
import {randomUUID} from 'node:crypto'
import {getPublicProduct} from '@/lib/catalog/products'
import {getCurrentProfile} from '@/lib/auth/session'
import {customerContactEmail} from '@/lib/auth/powersemi-credentials'
import {checkoutBillingChoice} from '@/lib/customers/billing-server'
import {hasEpsShippingLocation,isValidCheckoutPhone} from '@/lib/orders/checkout-contact'
import {epsProductResumePath,epsProductTotal,readEpsProductSelection} from '@/lib/orders/eps-product-checkout'
import {runProductCheckout} from '@/lib/orders/run-product-checkout'
import {availableEpsGateway} from '@/lib/payments/eps-server'
import {createSupabaseAdminClient} from '@/lib/supabase/admin'
import {brandOrigin,category} from './access'

// Only called from the brand endpoint after checking both Host and Origin.
// The browser supplies the displayed amount for comparison, never the charge.
export async function orderFromCard(form:FormData) {
  const origin=brandOrigin()!
  const go=(path:string)=>new Response(null,{status:303,headers:{
    Location:new URL(path,origin).toString(),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'
  }})
  const slug=String(form.get('slug')??'')
  if(!/^[a-z0-9-]{1,120}$/.test(slug))return new Response(null,{status:400})
  const [product,scope]=await Promise.all([getPublicProduct(slug),category()])
  if(!product||product.business_category_id!==scope.id)return new Response(null,{status:404})
  const selection=readEpsProductSelection(form.get('quantity'),null)
  const path='/products/'+slug
  const back=(error:string)=>go(path+'?'+new URLSearchParams({error})+'#purchase')
  if(!selection || product.product_type!=='simple')return go(path+'#purchase')
  if(product.available<selection.quantity)return back('This pack is out of stock.')
  const total=epsProductTotal(product.sale_price??product.regular_price,selection.quantity)
  if(product.currency!=='BDT'||!total||Number(total)!==Number(form.get('expected_total')))return back('Review the current price before ordering.')
  const next=epsProductResumePath(slug,selection)
  const {user,profile}=await getCurrentProfile()
  if(!user)return go('/login?'+new URLSearchParams({next}))
  if(!profile||profile.status!=='active'||profile.archived_at||!['customer','admin'].includes(profile.role))return back('Use an active customer account to order.')
  const gateway=await availableEpsGateway()
  if(!gateway?.test_mode)return back('EPS sandbox is not connected yet. No order or payment was made.')
  const [{data:addresses,error},billing]=await Promise.all([
    createSupabaseAdminClient().from('customer_addresses')
      .select('id,phone,city,postal_code,country_code,is_default_shipping')
      .eq('profile_id',profile.id).eq('is_default_shipping',true).limit(2),
    checkoutBillingChoice(profile.id),
  ])
  const address=addresses?.length===1?addresses[0]:null
  if(error||billing||!address||!hasEpsShippingLocation(address)||!isValidCheckoutPhone(address.phone??''))return go(next)
  const fields=new FormData()
  const email=customerContactEmail(profile.email,user.email)
  for(const [key,value] of Object.entries({
    address_id:address.id,billing_phone:address.phone,billing_email:email||'',
    quantity:String(selection.quantity),operation_id:randomUUID(),expected_total:total,show_gateway_progress:'1'
  }))fields.set(key,value)
  const result=await runProductCheckout({id:product.id,slug},fields)
  if(result.redirectTo)return go(result.redirectTo)
  if(result.checkoutUrl)return go(result.checkoutUrl)
  return back(result.error||'Please review your order.')
}
