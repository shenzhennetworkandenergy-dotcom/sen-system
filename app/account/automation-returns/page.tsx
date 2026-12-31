import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { startGeneralConversationAction } from "@/app/account/messages/actions";
import { storeOrigin } from "@/lib/orders/automation";

async function eligible() {
  const {profile} = await requireProfile(["customer","admin"]);
  if (profile.archived_at) redirect("/logout");
  const {data,error} = await createSupabaseAdminClient().from("sales_orders")
    .select("id,order_number,sales_order_items!inner(id,product_name_snapshot,quantity,sales_return_items(quantity),products!inner(business_categories!products_business_category_id_fkey!inner(slug)))")
    .eq("customer_profile_id",profile.id).in("customer_status",["delivered","received"]).neq("status","cancelled")
    .eq("sales_order_items.products.business_categories.slug","industrial-automation")
    .order("created_at",{ascending:false});
  if(error) throw new Error("Cannot load eligible orders.");
  return data.flatMap(order=>order.sales_order_items.map(item=>({
    number:order.order_number, id:item.id, name:item.product_name_snapshot,
    remaining:Number(item.quantity)-item.sales_return_items.reduce((n,r)=>n+Number(r.quantity),0)
  }))).filter(item=>item.remaining>=1);
}
async function requestReturn(form:FormData) {
  "use server";
  const item=(await eligible()).find(item=>item.id===form.get("line"));
  const qty=Number(form.get("quantity"));
  const reason=String(form.get("reason")??"").trim().slice(0,1200);
  if (!item || !Number.isSafeInteger(qty) || qty<1 || qty>item.remaining || !reason) redirect("/account/automation-returns?invalid=1");
  const message=new FormData();
  message.set("subject","Automation return · "+item.number);
  message.set("message",item.number+" / "+item.name+" (line "+item.id+") × "+qty+"\n"+reason);
  message.set("return_path","/account/automation-returns");
  return startGeneralConversationAction(message);
}
export default async function Returns({searchParams}:{searchParams:Promise<Record<string,string>>}) {
  const items=await eligible();
  const query=await searchParams;
  return <main lang="bn" className="mx-auto max-w-xl p-6">
    <a className="text-orange-700" href={storeOrigin}>← SEN Automation</a>
    <h1 className="my-4 text-2xl font-bold">রিটার্নের আবেদন</h1>
    <p>ডেলিভারি পাওয়া পণ্য বাছুন। SEN আবেদন যাচাই করে আপনার ইনবক্সে জানাবে।</p>
    {query.chatSuccess && <p role="status">আবেদন পাঠানো হয়েছে।</p>}
    {(query.invalid || query.chatError) && <p role="alert">পণ্য, কারণ ও পরিমাণ যাচাই করে আবার চেষ্টা করুন।</p>}
    {items.length ? <form action={requestReturn} className="my-6 grid gap-3">
      <label>অর্ডার ও পণ্য<select name="line" required className="w-full border p-2">{items.map(i=><option value={i.id} key={i.id}>{i.number} · {i.name} (সর্বোচ্চ {i.remaining})</option>)}</select></label>
      <label>পরিমাণ<input required type="number" min={1} name="quantity" defaultValue={1} className="w-full border p-2"/></label>
      <label>কারণ<textarea name="reason" required maxLength={1200} className="w-full border p-2"/></label>
      <button className="rounded bg-orange-600 p-3 text-white">আবেদন পাঠান</button>
    </form>:<p className="my-5">এই মুহূর্তে রিটার্নের জন্য উপযুক্ত অটোমেশন পণ্য নেই।</p>}
    <Link href="/account/messages" className="underline">ইনবক্স</Link> · <Link href="/account/orders" className="underline">অর্ডার ও ইনভয়েস</Link>
  </main>;
}
