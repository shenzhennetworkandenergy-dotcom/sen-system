"use server";
import {brandRequest,category} from "@/lib/attara/access";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentProfile, requireProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { wholeNumberFromForm } from "@/lib/validation/numbers";
import { epsProductResumePath, readEpsProductSelection } from "@/lib/orders/eps-product-checkout";
import { checkoutErrorMessage, isExpectedCheckoutRejection } from "@/lib/orders/checkout-errors";
import { hasEpsShippingLocation, isValidCheckoutPhone } from "@/lib/orders/checkout-contact";
import { createHash } from "node:crypto";
import { availableEpsGateway, startEpsPayment } from "@/lib/payments/eps-server";
import { orderCartPath } from "@/lib/whatsapp/cart-link";
import { bdtAmount } from "@/lib/payments/eps";
import { customerCashOnDeliveryEnabled } from "@/lib/payments/customer-cod";

const uuid=(value:unknown)=>{const id=String(value??"");if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error("Invalid product.");return id;};
async function addProductToCart(productId:string,form:FormData){
  const {profile}=await requireProfile(["customer","admin"]),db=createSupabaseAdminClient();let quantity:number;try{quantity=wholeNumberFromForm(form,"quantity","Quantity",{required:true,minimum:1,maximum:99})!;}catch(error){redirect(`/products?error=${encodeURIComponent(error instanceof Error?error.message:"Quantity is invalid.")}`);}
  const requestedVariation=String(form.get("variation_id")??"").trim();
  const {data:product}=await db.from("products").select("id,business_category_id,product_type,allow_backorders,status,public_catalogue_visible").eq("id",uuid(productId)).maybeSingle();
  if(!product||(await brandRequest() && product.business_category_id!==(await category()).id)||product.status!=="active"||!product.public_catalogue_visible)redirect("/products?error=Product%20is%20not%20available.");
  let variationId:string|null=null;
  let allowBackorders=product.allow_backorders;
  if(product.product_type==="variable"){
    if(!requestedVariation)redirect(`/products?error=${encodeURIComponent("Select a product configuration first.")}`);
    const {data:variation}=await db.from("product_variations").select("id,allow_backorders,status").eq("id",uuid(requestedVariation)).eq("product_id",productId).eq("status","active").maybeSingle();
    if(!variation)redirect(`/products?error=${encodeURIComponent("The selected configuration is not available.")}`);
    variationId=variation.id;
    allowBackorders=variation.allow_backorders;
  }else if(requestedVariation){
    redirect(`/products?error=${encodeURIComponent("This product does not use configurations.")}`);
  }
  let balanceQuery=db.from("inventory_balances").select("available").eq("product_id",productId);
  balanceQuery=variationId?balanceQuery.eq("variation_id",variationId):balanceQuery.is("variation_id",null);
  const {data:balance}=await balanceQuery;
  const available=(balance??[]).reduce((sum,row)=>sum+Number(row.available),0);
  if(available<quantity&&!allowBackorders)redirect(`/products?error=${encodeURIComponent("This configuration is out of stock. Request a quotation instead.")}`);
  let {data:cart}=await db.from("shopping_carts").select("id").eq("profile_id",profile.id).eq("status","active").maybeSingle();
  if(!cart){const created=await db.from("shopping_carts").insert({profile_id:profile.id,currency:"BDT"}).select("id").single();if(created.error||!created.data)redirect("/products?error=Unable%20to%20create%20cart.");cart=created.data;}
  let existingQuery=db.from("shopping_cart_items").select("id,quantity").eq("cart_id",cart.id).eq("product_id",productId);
  existingQuery=variationId?existingQuery.eq("variation_id",variationId):existingQuery.is("variation_id",null);
  const {data:existing}=await existingQuery.maybeSingle();
  const result=existing?await db.from("shopping_cart_items").update({quantity:Math.min(99,Number(existing.quantity)+quantity),updated_at:new Date().toISOString()}).eq("id",existing.id):await db.from("shopping_cart_items").insert({cart_id:cart.id,product_id:productId,variation_id:variationId,quantity});
  if(result.error)redirect("/products?error=Unable%20to%20add%20this%20product.");
  revalidatePath("/cart");revalidatePath("/");
}
export async function addToCartAction(productId:string,productSlug:string,form:FormData){
  await addProductToCart(productId,form);
  redirect(`/products/${encodeURIComponent(productSlug)}?success=Product%20added%20to%20cart.`);
}
export async function orderNowAction(productId:string,productSlug:string,form:FormData){
  if (!(await getCurrentProfile()).user) {
    const selection = readEpsProductSelection(form.get("quantity"), form.get("variation_id"));
    if (!selection) redirect(`/products/${encodeURIComponent(productSlug)}`);
    redirect(`/login?${new URLSearchParams({ next: epsProductResumePath(productSlug, selection) })}`);
  }
  await addProductToCart(productId,form);
  redirect("/cart?success=Review%20your%20order%20and%20confirm%20checkout.");
}
export async function updateCartAction(form:FormData){
  const { profile } = await requireProfile(["customer", "admin"]);
  const db = createSupabaseAdminClient();
  const itemId = uuid(form.get("item_id"));
  let quantity: number;
  try {
    quantity = form.get("cart_action") === "remove"
      ? 0
      : wholeNumberFromForm(form, "quantity", "Quantity", { required: true, minimum: 0, maximum: 99 })!;
  } catch (error) {
    redirect(`/cart?error=${encodeURIComponent(error instanceof Error ? error.message : "Quantity is invalid.")}`);
  }
  const { data: changed, error } = await db.rpc("update_active_cart_item", {
    requested_profile_id: profile.id,
    requested_item_id: itemId,
    requested_quantity: quantity,
  });
  if (error) redirect("/cart?error=Unable%20to%20update%20cart.");
  revalidatePath("/cart");
  if (!changed) redirect("/cart?error=This%20item%20is%20no%20longer%20in%20your%20active%20cart.");
  redirect(quantity === 0 ? "/cart?success=Item%20removed." : "/cart?success=Cart%20updated.");
}
export async function checkoutAction(form:FormData){
  return checkout(form, null);
}

export async function checkoutOrderLinkAction(linkId: string, form: FormData) {
  if (!orderCartPath(linkId) || form.get("payment_method") !== "eps") redirect("/cart");
  return checkout(form, linkId);
}

async function checkout(form: FormData, linkId: string | null) {
  const cartUrl = linkId ? orderCartPath(linkId) + "&" : "/cart?";
  const {profile}=await requireProfile(["customer","admin"]);
  const paymentMethod=String(form.get("payment_method")??"");
  if(form.get("confirmed")!=="yes"||!["cash_on_delivery","eps"].includes(paymentMethod))redirect(cartUrl + "error=Review%20and%20confirm%20your%20billing%20information.");
  if(paymentMethod==="cash_on_delivery" && !(await customerCashOnDeliveryEnabled()))redirect(cartUrl + "error=Cash%20on%20delivery%20is%20temporarily%20unavailable.");
  const originalSelection=form.getAll("selected_item_id");
  const selectedItemIds=[...new Set(originalSelection.map(String))].sort();
  if(!selectedItemIds.length || selectedItemIds.length!==originalSelection.length ||
    selectedItemIds.some(id=>!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    redirect(cartUrl + "error=Select%20the%20cart%20items%20you%20want%20to%20order.");
  }
  let expectedTotal:string;
  const submittedTotal = form.get("expected_total");
  try {
    expectedTotal = paymentMethod === "cash_on_delivery" && submittedTotal === "0.00" ? "0.00" : bdtAmount(submittedTotal);
  } catch {
    redirect(cartUrl + "error=Review%20your%20current%20cart%20total%20before%20paying.");
  }
  const addressId=uuid(form.get("address_id"));
  const email=String(form.get("billing_email")??"").trim().toLowerCase().slice(0,254);
  const phone=String(form.get("billing_phone")??"").trim().slice(0,40);
  const notes=String(form.get("notes")??"").slice(0,4000);
  const validEmail=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  const validPhone=isValidCheckoutPhone(phone);
  if(email&&!validEmail)redirect(cartUrl + "error=Enter%20a%20valid%20billing%20email.");
  if(!validPhone)redirect(cartUrl + "error=Enter%20a%20valid%20contact%20phone%20number.");
  if(paymentMethod==="eps"){
    const admin=createSupabaseAdminClient();
    const gateway=await availableEpsGateway();
    if(!gateway)redirect(cartUrl + "error=Online%20payment%20is%20temporarily%20unavailable.");
    const {data:address}=await admin.from("customer_addresses").select("postal_code,city,country_code").eq("id",addressId).eq("profile_id",profile.id).maybeSingle();
    if(!address||!hasEpsShippingLocation(address))redirect(cartUrl + "error=Choose%20a%20valid%20shipping%20district%20for%20online%20payment.");
    const operationId=uuid(form.get("operation_id"));
    const personal = form.get("billing_identity") === "personal";
    const fingerprint=createHash("sha256").update(JSON.stringify([profile.id,addressId,email,phone,notes,expectedTotal,selectedItemIds,...(linkId ? [linkId] : []),...(personal ? ["personal"] : [])])).digest("hex");
    const {data:orderId,error}=await admin.rpc(linkId ? "checkout_whatsapp_cart" : "customer_checkout_selected_cart_eps",{
      ...(linkId ? { link_id: linkId } : {}), actor_profile_id:profile.id,requested_address_id:addressId,requested_notes:notes,requested_email:email||null,requested_phone:phone,requested_operation_id:operationId,requested_fingerprint:fingerprint,requested_expected_total:expectedTotal,requested_item_ids:selectedItemIds,...(personal ? { requested_personal_billing: true } : {})});
    if(error||!orderId)redirect(`${cartUrl}error=${encodeURIComponent(checkoutErrorMessage(error))}`);
    revalidatePath("/cart");revalidatePath("/account/orders");
    let checkoutUrl: string;
    try {
      checkoutUrl = await startEpsPayment(orderId, profile.id);
    } catch {
      redirect(`/account/orders/${orderId}/pay?error=Could%20not%20prepare%20EPS.%20Check%20the%20payment%20status%20or%20return%20to%20your%20cart.`);
    }
    redirect(checkoutUrl);
  }
  const db=await createSupabaseServerClient();
  const {data:orderId,error}=await db.rpc("customer_checkout_selected_cart_cod",{actor_profile_id:profile.id,requested_address_id:addressId,requested_notes:notes,requested_email:email||null,requested_phone:phone,requested_expected_total:expectedTotal,requested_item_ids:selectedItemIds});
  if(error||!orderId){
    if(!isExpectedCheckoutRejection(error)){
      console.error("COD checkout failed",{code:error?.code,message:error?.message});
    }
    redirect(`/cart?error=${encodeURIComponent(checkoutErrorMessage(error))}`);
  }
  revalidatePath("/cart");revalidatePath("/account/orders");redirect(`/account/orders/${orderId}?success=Order%20placed.`);
}
