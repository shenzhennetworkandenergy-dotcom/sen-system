import {redirect} from 'next/navigation';
import {ProductForm} from '@/components/inventory/ProductForm';
import {getProductOptions} from '@/lib/inventory/products';
import {category,manager} from '@/lib/attara/access';
import {createAttaraProduct} from '@/app/admin/products/actions';

export default async function Upload({searchParams}:{searchParams:Promise<{error?:string}>}){
  const actor=await manager();
  if(!actor)redirect('/manage');
  const [options,cat,params]=await Promise.all([getProductOptions(),category(),searchParams]);
  const scoped={...options,businessCategories:options.businessCategories.filter(c=>c.id===cat.id),
    categories:options.categories.filter(c=>c.business_category_id===cat.id),attributes:[]};
  return <main className="aa-upload mx-auto w-full max-w-5xl px-5 py-10">
    <a href="/manage">← Back to products</a>
    <h1 className="my-6 text-4xl">Add a fragrance</h1>
    {params.error && <p role="alert" className="mb-4 text-red-800">{params.error}</p>}
    <ProductForm action={createAttaraProduct} options={scoped} brandPanel delegatedStock={!!actor.editor_id} product={{brand_id:options.brands.find(b=>b.name==="Al Attara")?.id}}/>
  </main>;
}
