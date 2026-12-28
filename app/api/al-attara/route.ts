import {isBackground} from '@/lib/attara/appearance';
import {handleOrderAction,panelOrders} from '@/lib/attara/orders';
import {hasFields,pageDefaults,readPage,writePage} from '@/lib/attara/pages';
import {attaraCheckoutTarget,reopenAttaraProduct} from '@/lib/attara/order';
import {brandStock,productEdit,productId,scopedBalances} from '@/lib/attara/product-edit';
import {revalidatePath} from 'next/cache';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {createSupabaseAdminClient} from '@/lib/supabase/admin';
import {getCurrentProfile} from '@/lib/auth/session';
import {getPublicProducts} from '@/lib/catalog/products';
import {clientIpHash,rateLimit} from '@/lib/chatbot/security';
import {manager,passHash,signInPanel,exitPanel,issue,brandOrigin,brandRequest,category,audit} from '@/lib/attara/access';

export const dynamic='force-dynamic';
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(error:string,status=400)=>response({error},status);
const denied=()=>fail('Sign in to the Al Attara panel.',401);
const tidy=(value:string|null)=>value?.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim() || '';
const settings=['home','products','about','contact','company','news','identity','navigation','appearance'];
const dbOf=createSupabaseAdminClient;

async function pages(privateView:boolean){
  const db=dbOf();
  const q=db.from('attara_pages').select('*').order('updated_at',{ascending:false});
  const {data,error}=await q;
  if(error)throw error;
  const defaults=Object.keys(pageDefaults).filter(key=>!data.some(row=>row.page_key===key))
    .map(key=>({page_key:key,visible:true,isDefault:true,...readPage(key as keyof typeof pageDefaults)}));
  const saved=await Promise.all(data.map(async p=>{
    if(!p.visible && !privateView) return {page_key:p.page_key,visible:false};
    const photo=p.photo?(await db.storage.from('attara-pages').createSignedUrl(p.photo,3600)).data?.signedUrl:null;
    return {...p,photo,...(hasFields(p.page_key)?readPage(p.page_key,p):{})};
  }));
  return [...saved,...defaults];
}
export async function GET(req:Request) {
  if(!await brandRequest()) return fail('Not found',404);
  try {
    const db=dbOf(), query=new URL(req.url).searchParams;
    if(query.has('orders')){
      if(!await manager())return denied();
      return await panelOrders(query);
    }
    if(query.has('inventory')){
      const slug=query.get('inventory')||''
      if(!/^[a-z0-9-]{1,120}$/.test(slug))return fail('Invalid product.')
      const cat=await category()
      const {data:p,error}=await db.from('products').select('regular_price,sale_price,inventory_balances(available)')
        .eq('slug',slug).eq('business_category_id',cat.id).eq('status','active').eq('public_catalogue_visible',true).maybeSingle()
      if(error)return fail('Stock check unavailable.',503)
      if(!p)return response({available:0,price:null})
      return response({available:p.inventory_balances.reduce((n:number,b:{available:number})=>n+Number(b.available),0),price:p.sale_price??p.regular_price})
    }
    if(query.has('admin')){
      const actor=await manager();
      if(!actor)return denied();
      const [cat,scope]=await Promise.all([
        category(), actor.editor_id ? db.rpc('attara_dhaka_warehouse') : null,
      ]);
      if(scope?.error)throw scope.error;
      const assigned=actor.editor_id ? (scope?.data ?? null) : undefined;
      if(query.has('product')){
        const id=query.get('product')||'';
        if(!productId(id))return fail('Invalid product.');
        const [product,locations]=await Promise.all([
          db.from('products')
            .select('id,updated_at,name,sku,regular_price,sale_price,currency,short_description,description,product_type,manage_stock,serial_tracking_required,batch_tracking_enabled,default_warehouse_id,inventory_balances(warehouse_id,location_id,variation_id,available)')
            .eq('id',id).eq('business_category_id',cat.id).neq('status','archived').maybeSingle(),
          actor.editor_id ? {data:[],error:null} : db.from('warehouses').select('id,name').eq('is_active',true).order('name'),
        ]);
        if(product.error||locations.error)throw product.error||locations.error;
        if(!product.data)return fail('Product unavailable.',404);
        const p=product.data;
        return response({item:{
          id:p.id,updated_at:p.updated_at,name:p.name,sku:p.sku,regular_price:p.regular_price,
          sale_price:p.sale_price,currency:p.currency,short_description:p.short_description,
          description:p.description,default_warehouse_id:actor.editor_id?null:p.default_warehouse_id,...brandStock(p,assigned),
        },warehouses:locations.data,dhakaOnly:!!actor.editor_id});
      }
      const {data:products,error}=await db.from('products')
        .select('id,name,sku,slug,status,public_catalogue_visible,regular_price,sale_price,inventory_balances(available,warehouse_id),product_media(id,is_primary,storage_path,visibility,media_type)')
        .eq('business_category_id',cat.id).neq('status','archived').order('updated_at',{ascending:false});
      if(error)throw error;
      const photos=products.map(p=>p.product_media.find((m:{is_primary:boolean;visibility:string;media_type:string})=>m.is_primary && m.visibility==='public' && m.media_type==='image')?.storage_path);
      const {data:urls}=photos.some(Boolean)?await db.storage.from('product-media').createSignedUrls(photos.filter(Boolean),3600):{data:[]};
      const items=products.map(({product_media,inventory_balances,...p},i)=>({...p,
        available:scopedBalances(inventory_balances,assigned).reduce((n,b)=>n+Number(b.available),0),
        photo:urls?.find(u=>u.path===photos[i])?.signedUrl,images:product_media.length}));
      const editors=actor.editor_id?[]:(await db.from('attara_editors').select('id,email').eq('owner_id',actor.owner_id)).data;
      return response({owner:!actor.editor_id,items,editors,pages:await pages(true)});
    }
    const [cat,{profile},content]=await Promise.all([category(),getCurrentProfile(),pages(false)]);
    const products=await getPublicProducts({category:cat.id,q:query.get('q')?.slice(0,120),sort:query.get('sort')||undefined});
    let count=0;
    if(profile?.status==='active' && profile.role==='customer'){
      const {data}=await db.from('shopping_carts').select('shopping_cart_items(quantity)').eq('profile_id',profile.id).eq('status','active').maybeSingle();
      count=data?.shopping_cart_items.reduce((n:number,line:{quantity:number})=>n+Number(line.quantity),0)??0;
    }
    return response({pages:content,count,checkout:attaraCheckoutTarget()?.action,signedIn:profile?.status==='active',items:products.map(p=>({
      name:p.name,slug:p.slug,sku:p.sku,brand:p.brand,description:tidy(p.short_description),price:p.sale_price??p.regular_price,
      regular:p.regular_price,photo:p.imageUrl,available:p.available,featured:p.featured
    }))});
  }catch(err){console.error('Attara catalogue',err instanceof Error?err.message:'unavailable');return fail('Catalogue unavailable. Please retry.',503)}
}
async function image(file:FormDataEntryValue|null){
  if(!(file instanceof File) || !file.size)return null;
  if(file.size>10*1024*1024 || !['image/png','image/webp','image/jpeg'].includes(file.type))throw Error('Invalid picture');
  return sharp(await file.arrayBuffer(),{limitInputPixels:32000000}).rotate()
    .resize(2200,2200,{fit:'inside',withoutEnlargement:true}).webp({quality:91}).toBuffer();
}
export async function POST(req:Request) {
  if(!await brandRequest() || req.headers.get('origin')!==brandOrigin())return fail('Invalid origin.',403);
  if(Number(req.headers.get('content-length')||0)>11534336)return fail('Choose an image under 10 MB.',413);
  try{
    const form=await req.formData(), db=dbOf();
    const read=(key:string)=>String(form.get(key)??'').trim();
    const action=read('action'),email=read('email').toLowerCase(),password=String(form.get('password')??'');
    if(action==='order')return reopenAttaraProduct(form)
    if(action==='logout'){await exitPanel();return response({ok:true})}
    if(action==='login'){
      if(!rateLimit(['attara-login:'+clientIpHash(req),'attara-email:'+email.slice(0,256)],10,300000))return fail('Please try again in five minutes.',429);
      if(!email || email.length>254 || !password || password.length>256 || !await signInPanel(email,password))return fail('Check your email and password.',401);
      return response({ok:true});
    }
    if(action==='ticket'){
      const actor=await manager(read('ticket'));
      if(!actor || actor.editor_id)return denied();
      await exitPanel(); await issue(actor);
      return response({ok:true});
    }
    const actor=await manager();
    if(!actor)return denied();
    const id=read('id');
    if(action==='manage-order')return await handleOrderAction(actor,form);
    if(action==='edit-product'){
      if(actor.editor_id && (form.has('warehouse_id')||form.has('default_warehouse_id')))
        return fail('Stock location is assigned by the system. Reopen the product.',403);
      let changes;
      try{changes=productEdit(form,!!actor.editor_id)}
      catch(err){return fail(err instanceof Error?err.message:'Check the product details.')}
      const {data:slug,error}=await db.rpc('attara_edit_product',{
        owner_profile:actor.owner_id,editor:actor.editor_id,...changes,
      });
      if(error){
        if(error.code==='P0002')return fail('Product unavailable.',404);
        if(error.code==='42501')return fail('You no longer have access to edit this product.',403);
        if(error.code==='AA409')return fail('This product or its stock changed. Reopen it to review the latest values.',409);
        if(error.code==='AA422')return fail('This stock change requires central inventory management.',422);
        if(error.code==='AA423')return fail('Stock setup unavailable. Please contact the super admin.',422);
        if(error.code==='22023')return fail('Check the product name, descriptions and prices.');
        console.error('Attara product edit failed',error.code);
        return fail('Could not save the product. Please try again.',503);
      }
      for(const path of ['/admin/products','/admin/products/'+id,'/admin/inventory','/products','/products/'+slug])
        revalidatePath(path);
      return response({ok:true});
    }
    if(action==='grant'||action==='revoke'){
      if(actor.editor_id)return fail('Only the central owner can manage access.',403);
      if(action==='grant'){
        if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254||password.length<12||password.length>256)return fail('Enter a valid email and a password of 12–256 characters.');
        const {error}=await db.from('attara_editors').insert({email,password_hash:await passHash(password),owner_id:actor.owner_id});
        if(error)return fail('Email already assigned or unavailable.',409);
      }else{
        const {data}=await db.from('attara_editors').delete().eq('id',id).eq('owner_id',actor.owner_id).select('id').maybeSingle();
        if(!data)return fail('No matching editor.',404);
      }
      await audit(actor,action,action==='grant'?email:id);
    }else if(action==='page'||action==='delete'){
      const key=read('key'),article=/^news-[0-9a-f-]{36}$/.test(key);
      if(!settings.includes(key)&&!article)return fail('Invalid page.');
      if(actor.editor_id && (['identity','navigation'].includes(key)||action==='delete'))return fail('Central access required.',403);
      const {data:old,error:loadError}=await db.from('attara_pages').select('*').eq('page_key',key).maybeSingle();
      if(loadError)throw loadError;
      if(action==='delete'){
        const {error}=await db.from('attara_pages').delete().eq('page_key',key);
        if(error)throw error;
      }else{
        const title=key==='appearance'?'Store background':read('title'),body=read('body');
        if(!title || title.length>120 || body.length>6000)return fail('Check title and text length.');
        if((key==='identity'||key==='appearance') && !isBackground(body))return fail('Invalid colour.');
        const copy=hasFields(key)?writePage(key,body,form,old):{body};
        if('error' in copy && copy.error)return fail(copy.error);
        const bytes=key==='company'?null:await image(form.get('photo'));
        let photo=read('clear')==='yes'?null:old?.photo;
        if(bytes){
          photo=randomUUID()+'.webp';
          const {error}=await db.storage.from('attara-pages').upload(photo,bytes,{contentType:'image/webp'});
          if(error)return fail('Image could not be saved.');
        }
        const visible=key==='company'||key==='appearance'||(actor.editor_id?(old?.visible??true):read('hidden')!=='yes');
        const {error}=await db.from('attara_pages').upsert({page_key:key,title,body:copy.body,photo,visible,updated_at:new Date().toISOString()});
        if(error)throw error;
      }
      await audit(actor,action,key);
    }else if(action==='photo'){
      const cat=await category();
      const {data:product}=await db.from('products').select('id,name').eq('id',id).eq('business_category_id',cat.id).neq('status','archived').maybeSingle();
      if(!product)return fail('Product unavailable.',404);
      const bytes=await image(form.get('photo'));
      if(!bytes)return fail('Select a photo first.');
      const path=id+'/'+randomUUID()+'.webp',bucket=db.storage.from('product-media');
      const {error}=await bucket.upload(path,bytes,{contentType:'image/webp'});
      if(error)return fail('Could not upload photo.');
      const {data:main}=await db.from('product_media').select('id').eq('product_id',id).eq('is_primary',true).is('variation_id',null).maybeSingle();
      const record={storage_path:path,original_file_name:'fragrance.webp',file_size:bytes.length,mime_type:'image/webp',media_type:'image',visibility:'public',uploaded_by:actor.owner_id,alt_text:product.name};
      const primary=!main || read('primary')==='yes';
      const media=db.from('product_media');
      const result=main&&primary?await media.update(record).eq('id',main.id).eq('product_id',id)
        :await media.insert({...record,product_id:id,media_purpose:primary?'main_product_image':'gallery_image',is_primary:primary});
      if(result.error){await bucket.remove([path]);return fail('Photo could not be linked.');}
      await audit(actor,'product.photo',id);
    }else return fail('Unknown operation.');
    return response({ok:true});
  }catch{ return fail('Unable to save. Check the image and form values.',400) }
}
