import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getBusinessCategories } from "@/lib/catalog/business-categories";
import { uuid } from "@/lib/customers/shenzhen-scope";
import { publicText, specRows } from "./catalogue.mjs";
import { workspace } from "./runtime.mjs";

// Stable page boundaries, including when the database's response limit is below our page size.
async function pages<T extends {id:string}>(read:(start:number,end:number)=>PromiseLike<{data:T[]|null,error:unknown,count:number|null}>) {
  const list:T[]=[];
  for (;;) {
    const {data,error,count}=await read(list.length,list.length+499);
    if(error||!data) throw Error("Catalogue unavailable");
    if(!data.length) return list;
    if(list.length && list.at(-1)?.id===data.at(-1)?.id) throw Error("Invalid catalogue page");
    list.push(...data);
    if(count==null?data.length<500:list.length>=count) return list;
  }
}

export async function publicProducts(detail="") {
  workspace();
  const db=createSupabaseAdminClient();
  const [groups,master,brands]=await Promise.all([
    getBusinessCategories(),
    pages((a,b)=>db.from("products").select("id,sku,name,slug,archived_at,model_number,manufacturer_part_number,business_category_id,product_type,status,public_catalogue_visible,brand_id",{count:"exact"})
      .eq("status","active").eq("public_catalogue_visible",true).order("id").range(a,b)),
    pages((a,b)=>db.from("brands").select("id,name,is_active",{count:"exact"}).eq("is_active",true).order("id").range(a,b))
  ]);
  const categories=groups.map(({id,name,slug,tagline})=>({id,name,slug,tagline}));
  const active=master.filter(p=>p.status==="active"&&p.public_catalogue_visible===true&&uuid.test(p.id)&&
    (!p.business_category_id||categories.some(c=>c.id===p.business_category_id)));
  const names=new Map(brands.filter(b=>b.is_active).map(b=>[b.id,publicText(b.name,150)]));
  const items=[];
  for(let i=0;i<active.length;i+=80) {
    const batch=active.slice(i,i+80);
    const parents=batch.filter(p=>p.product_type==="variable").map(p=>p.id);
    const [options,media]=await Promise.all([
      parents.length ? pages((a,b)=>db.from("product_variations").select("id,sku,product_id,status,combination_key",{count:"exact"})
        .eq("status","active").in("product_id",parents).order("id").range(a,b)) : [],
      pages((a,b)=>db.from("product_media").select("id,product_id,variation_id,is_primary,sort_order",{count:"exact"})
        .eq("visibility","public").eq("media_type","image").in("product_id",batch.map(p=>p.id)).order("id").range(a,b)),
    ]);
    media.sort((x,y)=>Number(y.is_primary)-Number(x.is_primary)||(x.sort_order??0)-(y.sort_order??0));
    for (const p of batch) {
      const variants=options.filter(v=>v.product_id===p.id&&v.status==="active"&&uuid.test(v.id));
      const entries=p.product_type==="variable"&&variants.length ? variants : [null];
      for(const v of entries) {
        const variant=v?.id||"", id=variant||p.id;
        const photos=media.filter(m=>m.product_id===p.id&&uuid.test(m.id));
        const photo=(variant&&photos.find(m=>m.variation_id===variant))||photos.find(m=>!m.variation_id);
        const sku=publicText(v?.sku||p.sku,120);
        const baseName=publicText(p.name,280)||publicText(p.model_number,160)||sku;
        if(!sku||!baseName)continue;
        const name=baseName+(v?" · "+publicText(v.combination_key,160):"");
        const info=id===detail?await details(p.id):undefined;
        items.push({product:p.id,slug:p.archived_at ? "" : String(p.slug||""),id,variant,name,sku,parentSku:publicText(p.sku,120),brand:names.get(p.brand_id||"")||"",
          category:p.business_category_id||"",model:publicText(p.model_number,160),part:publicText(p.manufacturer_part_number,120),
          displayOnly:p.product_type!=="simple"&&!variant,image:photo?"/products/media/"+photo.id:"",info});
      }
    }
  }
  return {items,categories};

  async function details(product:string) {
    const {data,error}=await db.from("products").select("description,short_description,specifications,warranty_information,country_of_origin,weight,length,width,height")
      .eq("id",product).eq("status","active").eq("public_catalogue_visible",true).maybeSingle();
    if(error||!data)throw Error("Details unavailable");
    const fields=data.specifications&&typeof data.specifications==="object"&&!Array.isArray(data.specifications)?data.specifications:{};
    return {zhDescription:publicText(fields.zh_description,10000),zhFeatures:publicText(fields.zh_features,3000),
      description:publicText(data.description,20000),summary:publicText(data.short_description,4000),
      specs:specRows({weight:data.weight,length:data.length,width:data.width,height:data.height,...fields,...(data.country_of_origin?{origin:data.country_of_origin}:{}),
        ...(data.warranty_information?{warranty:data.warranty_information}:{})})};
  }
}

export async function productImage(id:string) {
  workspace();
  const db=createSupabaseAdminClient();
  const missing=()=>new Response(null,{status:404});
  if(!uuid.test(id))return missing();
  const {data:media}=await db.from("product_media").select("product_id,variation_id,storage_path")
    .eq("id",id).eq("visibility","public").eq("media_type","image").maybeSingle();
  if(!media?.storage_path)return missing();
  const {data:product}=await db.from("products").select("id,business_category_id").eq("id",media.product_id)
    .eq("status","active").eq("public_catalogue_visible",true).maybeSingle();
  if(!product||product.business_category_id&&!(await getBusinessCategories()).some(c=>c.id===product.business_category_id))return missing();
  if(media.variation_id){
    const {data}=await db.from("product_variations").select("id").eq("product_id",product.id).eq("status","active").eq("id",media.variation_id).maybeSingle();
    if(!data)return missing();
  }
  const {data}=await db.storage.from("product-media").download(media.storage_path);
  if(!data||data.size>10*1024*1024||!/^image\/(jpeg|png|webp|avif|gif)$/.test(data.type))return missing();
  return new Response(data,{headers:{"Content-Type":data.type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
