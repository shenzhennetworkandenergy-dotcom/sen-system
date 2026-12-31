import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentProfile, requireProfile } from "@/lib/auth/session";
import { cookieName, storeOrigin, unseal } from "@/lib/orders/automation";
import { checkoutIntentSecret } from "@/lib/orders/powersemi-checkout";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function intentFor(id?: string) {
  return unseal((await cookies()).get(cookieName)?.value ?? "", id, checkoutIntentSecret());
}

async function confirm(id: string, form: FormData) {
  "use server";
  const { profile } = await requireProfile(["customer","admin"]);
  const intent = await intentFor(id);
  if (!intent || profile.archived_at) redirect(storeOrigin);
  const { data, error } = await createSupabaseAdminClient().rpc("confirm_automation_selection",{
    actor_id: profile.id, request_id:id, purpose:intent.purpose, selection:intent.lines,
    subject_line:String(form.get("subject") ?? "").trim().slice(0,200) || "SEN Automation",
  });
  if (error || !data) redirect("/checkout/automation?request="+id+"&error=1");
  (await cookies()).delete(cookieName);
  redirect(intent.purpose === "quote" ? "/account/quotations/"+data : "/cart");
}

function Frame({children}:{children:React.ReactNode}) {
  return <main className="mx-auto my-12 max-w-2xl rounded-xl border bg-white p-6" lang="bn">
    <a className="font-bold text-orange-700" href={storeOrigin}>← SEN Automation</a>
    <div className="mt-5">{children}</div>
  </main>;
}

export default async function Review({searchParams}:{searchParams:Promise<{ request?:string; error?:string }>}) {
  const {request,error:notice} = await searchParams;
  const intent = await intentFor(request);
  if (!intent) return <Frame>এই তালিকার সময় শেষ হয়েছে। আবার পণ্য বাছুন।</Frame>;
  const {user,profile} = await getCurrentProfile();
  if (!user) redirect("/login?"+new URLSearchParams({next:"/checkout/automation?request="+intent.id}));
  if (profile?.status!=="active" || profile.archived_at || !["customer","admin"].includes(profile.role)) {
    return <Frame>সক্রিয় SEN অ্যাকাউন্ট প্রয়োজন।</Frame>;
  }
  const db=createSupabaseAdminClient();
  const {data,error}=await db.from("products").select("id,name,currency,regular_price,sale_price,business_categories!products_business_category_id_fkey!inner(slug,is_active,archived_at)")
    .in("id",intent.lines.map(line=>line[0])).eq("status","active").is("archived_at",null)
    .eq("business_categories.slug","industrial-automation").eq("business_categories.is_active",true)
    .is("business_categories.archived_at",null).eq("public_catalogue_visible",true).eq("product_type","simple");
  const rows = intent.lines.map(([id,qty,price,currency])=>{
    const item=data?.find(row=>row.id===id);
    if (!item || (item.sale_price??item.regular_price)!==price || item.currency!==currency) return null;
    return {id,qty,price,currency,name:item.name};
  });
  if (error || rows.some(row=>!row)) return <Frame>পণ্যের দাম বা প্রকাশের তথ্য বদলেছে। নতুন তালিকা দেখে আবার বাছুন।</Frame>;
  const quote=intent.purpose==="quote";
  return <Frame>
    <h1 className="mb-5 text-2xl font-bold">{quote?"নিজের কোটেশন তৈরি করুন":"কার্টে নেওয়ার আগে যাচাই করুন"}</h1>
    {notice && <p role="alert" className="my-4 text-red-800">সংরক্ষণ হয়নি। দাম ও স্টক যাচাই করুন। আগের কার্ট থাকলে <a className="underline" href="/cart">কার্ট দেখুন</a>।</p>}
    {rows.map(row=>row && <div className="border-b py-3" key={row.id}><b>{row.name}</b><p>{row.qty} × {row.currency} {row.price.toLocaleString("en-BD",{maximumFractionDigits:4})}</p></div>)}
    <form action={confirm.bind(null,intent.id)} className="mt-6 grid gap-4">
      {quote && <label>কোটেশনের বিষয় বা প্রতিষ্ঠানের নাম<input className="mt-1 w-full rounded-lg border p-3" name="subject" maxLength={200} defaultValue={profile.company_name||"SEN Automation"}/></label>}
      <button type="submit" className="rounded-lg bg-orange-600 p-3 font-bold text-white">{quote?"কোটেশন সংরক্ষণ করুন":"SEN কার্টে নিন"}</button>
    </form>
  </Frame>;
}
