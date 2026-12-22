"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  createSaleAction,
  createSaleFromQuotationAction,
  updateDraftSaleAction,
} from "@/app/admin/sales/actions";
import { CustomerTypeahead } from "@/components/customers/CustomerTypeahead";
import {
  SaleProductPicker,
  type SalePickerProduct,
} from "@/components/sales/SaleProductPicker";
import {
  approvedQuotationReason,
  buildSaleBuilderSubmission,
  createBlankSaleBuilderRow,
  createSaleBuilderInitialState,
  saleBuilderRowControlState,
  type SaleEditInitial,
  type SaleBuilderRow,
} from "@/components/sales/sale-builder-state";
import type { CustomerSearchOption } from "@/lib/customers/search";
import { QUOTATION_STOCK_SAVED } from "@/lib/inventory/quotation-stock";
import type { QuotationSaleInitial } from "@/lib/quotations/sale-conversion-types";
import { roundMoney } from "@/lib/validation/numbers";

import { billingTitle, billingContact, type BillingRecord } from "@/lib/customers/billing";

type Customer = CustomerSearchOption & { billing?: BillingRecord | null };
type Product = SalePickerProduct;
type Variation = { id:string; product_id:string; name:string|null; sku:string; regular_price:number|null; sale_price:number|null };
type Balance = { product_id:string; variation_id:string|null; warehouse_id:string; available:number };
type Address = { id:string; profile_id:string; recipient_name:string; address_line_1:string; city:string; country_code:string; is_default_shipping:boolean };
type Warehouse = { id:string; code:string; name:string };

const field = "mt-1 w-full rounded-lg border bg-[var(--surface)] px-3 py-2";

export function SaleBuilder({
  customers,
  products,
  variations,
  balances,
  warehouses,
  addresses,
  initialQuotation,
  initialSale,
  canAdjustQuotationStock = false,
}: {
  customers: Customer[];
  products: Product[];
  variations: Variation[];
  balances: Balance[];
  warehouses: Warehouse[];
  addresses: Address[];
  initialQuotation?: QuotationSaleInitial;
  initialSale?: SaleEditInitial;
  canAdjustQuotationStock?: boolean;
}) {
  const router = useRouter();
  const stockPopup = useRef<Window | null>(null);
  const [blockedStockPopupRow, setBlockedStockPopupRow] = useState("");
  const [initialState] = useState(() =>
    createSaleBuilderInitialState(initialQuotation, warehouses, () => crypto.randomUUID(), initialSale),
  );
  const [customerId, setCustomerId] = useState(() => initialState.customerId);
  const [warehouseId, setWarehouseId] = useState(() => initialState.warehouseId);
  const [addressId, setAddressId] = useState(() => initialState.addressId);
  const [billingAddressId, setBillingAddressId] = useState(() => initialState.billingAddressId);
  const [rows, setRows] = useState<SaleBuilderRow[]>(() => initialState.rows);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(() => initialState.expectedDeliveryDate);
  const [discountAmount, setDiscountAmount] = useState(() => initialState.discountAmount);
  const [shippingAmount, setShippingAmount] = useState(() => initialState.shippingAmount);
  const [serviceAmount, setServiceAmount] = useState(() => initialState.serviceAmount);
  const [taxAmount, setTaxAmount] = useState(() => initialState.taxAmount);
  const [discountReason, setDiscountReason] = useState(() => initialState.discountReason);
  const [customerNotes, setCustomerNotes] = useState(() => initialState.customerNotes);
  const [internalNotes, setInternalNotes] = useState(() => initialState.internalNotes);

  useEffect(() => {
    if (!canAdjustQuotationStock) return;
    const refreshStock = (event: MessageEvent) => {
      if (!stockPopup.current || event.origin !== window.location.origin ||
          event.source !== stockPopup.current || event.data !== QUOTATION_STOCK_SAVED) return;
      stockPopup.current = null;
      router.refresh();
    };
    window.addEventListener("message", refreshStock);
    return () => window.removeEventListener("message", refreshStock);
  }, [canAdjustQuotationStock, router]);

  function openStockPopup(row: SaleBuilderRow) {
    if (stockPopup.current && !stockPopup.current.closed) {
      stockPopup.current.focus();
      return;
    }
    const query = new URLSearchParams({ from: "quotation-sale", warehouse: warehouseId });
    if (row.variation_id) query.set("variation", row.variation_id);
    stockPopup.current = window.open(
      `/admin/products/${encodeURIComponent(row.product_id)}/stock/add?${query}`,
      "_blank",
      "popup,width=880,height=800",
    );
    setBlockedStockPopupRow(stockPopup.current ? "" : row.key);
  }

  function deliveryFor(id: string) {
    const bill = customers.find(item => item.id === id)?.billing?.main;
    if (bill?.address_line && bill.city && bill.phone) return "";
    return addresses.find(address => address.profile_id === id && address.is_default_shipping)?.id ?? "";
  }
  const customer = customers.find((item) => item.id === customerId);
  const [personal, setPersonal] = useState(false);
  const identity = personal ? customer?.billing?.personal : customer?.billing?.main;
  const addressKey = customerId + (personal ? ":personal" : ":primary");
  const customerAddresses = addresses.filter((item) => item.profile_id === customerId);
  const validProductIds = useMemo(() => new Set(products.map((product) => product.id)), [products]);
  const selected = useMemo(() => rows.map((row) => {
    const product = products.find((item) => item.id === row.product_id);
    const variation = variations.find((item) => item.id === row.variation_id);
    const available = balances
      .filter((item) => item.product_id === row.product_id && item.warehouse_id === warehouseId && (!row.variation_id || item.variation_id === row.variation_id))
      .reduce((total, item) => total + Number(item.available), 0);
    const gross = Number(row.quantity || 0) * Number(row.unit_price || 0);
    const discount = Math.min(gross, Number(row.line_discount || 0) + gross * Number(row.discount_percent || 0) / 100);
    return { ...row, product, variation, available, gross, discount, lineTotal:gross-discount };
  }), [rows, products, variations, balances, warehouseId]);
  const submission = useMemo(
    () => buildSaleBuilderSubmission(
      rows,
      warehouseId,
      validProductIds,
      initialQuotation,
      { discountAmount, serviceAmount, discountReason },
      initialSale,
    ),
    [rows, warehouseId, validProductIds, initialQuotation, discountAmount, serviceAmount, discountReason, initialSale],
  );

  const update = (key:string, patch:Partial<SaleBuilderRow>) =>
    setRows((current) => current.map((row) => row.key === key ? { ...row, ...patch } : row));
  const subtotal = selected.reduce((total, item) => total + item.lineTotal, 0);
  const defaultQuotationReason = initialQuotation
    ? approvedQuotationReason(initialQuotation.reference)
    : "";

  const action = initialSale
    ? updateDraftSaleAction.bind(null, initialSale.saleId)
    : initialQuotation
      ? createSaleFromQuotationAction
      : createSaleAction;

  return <form action={action} className="space-y-4">
    <input type="hidden" name="items" value={JSON.stringify(submission.items)}/>
    {initialSale ? <input type="hidden" name="expected_updated_at" value={initialSale.updatedAt}/> : null}
    {initialQuotation ? <>
      <input type="hidden" name="quotation_id" value={initialQuotation.quotationId}/>
      <input type="hidden" name="adjustments" value={JSON.stringify(submission.adjustments)}/>
    </> : null}
    <section className="grid gap-4 rounded-xl border bg-[var(--surface)] p-4 lg:grid-cols-3">
      <CustomerTypeahead
        customers={customers}
        selectedCustomerId={customerId}
        locked={Boolean(initialQuotation || initialSale)}
        onSelectionChange={(selectedCustomer) => {
          setPersonal(false);
          setCustomerId(selectedCustomer?.id ?? "");
          setAddressId(selectedCustomer ? deliveryFor(selectedCustomer.id) : "");
          setBillingAddressId("");
        }}
        fieldClassName={field}
      />
      <label className="text-sm font-semibold">Sales source<select name="sales_source" defaultValue={initialSale?.salesSource} disabled={Boolean(initialSale)} className={field}>{["website","facebook","whatsapp","phone","email","direct_office","existing_customer","sales_representative","referral","other"].map((item)=><option key={item} value={item}>{item.replaceAll("_"," ")}</option>)}</select></label>
      <label className="text-sm font-semibold">Expected delivery<input name="expected_delivery_date" type="date" value={expectedDeliveryDate} disabled={Boolean(initialSale)} onChange={(event)=>setExpectedDeliveryDate(event.target.value)} className={field}/></label>
      {!initialSale && identity && <div className="grid items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm text-slate-900 lg:col-span-3 lg:grid-cols-[minmax(200px,1fr)_2fr]">
        {customer?.billing?.personal ? <label className="font-semibold">Bill this purchase to
          <select className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2" name="billing_identity"
            value={personal ? "personal" : "primary"} onChange={event => {
              const next = event.target.value === "personal";
              setPersonal(next);
              setBillingAddressId("");
              setAddressId(next ? "" : deliveryFor(customerId));
            }}>
            <option value="primary">Company · {customer.billing.main.company_name}</option>
            <option value="personal">Personal · {customer.billing.personal.full_name}</option>
          </select>
        </label> : <p className="font-semibold">{identity.company_name ? "Company" : "Individual"} billing</p>}
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <strong className="text-base">{billingTitle(identity)}</strong>
          {billingContact(identity) && <p>Contact Person · {billingContact(identity)}</p>}
          <p>{[identity.phone,identity.email].filter(Boolean).join(" · ")}</p>
          <p>{identity.address_line ? [identity.address_line,identity.city,identity.region,identity.postal_code,identity.country].filter(Boolean).join(", ") : "Uses the sale address"}</p>
        </div>
      </div>}
      <label className="text-sm font-semibold">Warehouse<select name="warehouse_id" value={warehouseId} disabled={Boolean(initialSale)} onChange={(event)=>setWarehouseId(event.target.value)} className={field} required>{warehouses.map((item)=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select>{initialSale ? <input type="hidden" name="warehouse_id" value={warehouseId}/> : null}</label>
      <label className="text-sm font-semibold">Delivery address<select name="address_id" value={addressId} disabled={Boolean(initialSale)} onChange={(event)=>setAddressId(event.target.value)} className={field}><option value="">{initialSale?.shippingAddressLabel || "Enter below"}</option>{customerAddresses.map((item)=><option key={item.id} value={item.id}>{item.recipient_name}, {item.address_line_1}</option>)}</select></label>
      <label className="text-sm font-semibold">Billing address<select name="billing_address_id" value={billingAddressId} disabled={Boolean(initialSale) || personal} onChange={(event)=>setBillingAddressId(event.target.value)} className={field}><option value="">{initialSale?.billingAddressLabel || (identity?.address_line ? "Use billing identity address" : "Same as delivery")}</option>{customerAddresses.map((item)=><option key={item.id} value={item.id}>{item.recipient_name}, {item.address_line_1}</option>)}</select></label>
      {!addressId && !initialSale ? <>
        <input key={`${addressKey}:name`} name="recipient_name" placeholder="Recipient name" defaultValue={identity ? identity.full_name || identity.company_name || "" : customer?.full_name ?? ""} className={field} required/>
        <input key={`${addressKey}:phone`} name="phone" placeholder="Phone" defaultValue={identity ? identity.phone ?? "" : customer?.phone ?? ""} className={field} required/>
        <input key={addressKey + "address"} defaultValue={identity?.address_line ?? ""} name="address_line_1" placeholder="Delivery address" className={field} required/>
        <input key={addressKey + "city"} defaultValue={identity?.city ?? ""} name="city" placeholder="City" className={field} required/>
        <input key={addressKey + "region"} name="region" placeholder="Region" className={field} defaultValue={identity?.region ?? ""}/>
        <input key={addressKey + "postal"} name="postal_code" placeholder="Postal code" className={field} defaultValue={identity?.postal_code ?? ""}/>
        <input key={addressKey + "country"} name="country_code" defaultValue={identity?.country?.length === 2 ? identity.country : "BD"} maxLength={2} className={field} required/>
      </> : null}
    </section>

    <section className="rounded-xl border bg-[var(--surface)] p-4">
      <div><h2 className="font-bold">Products and pricing</h2><p className="text-sm text-[var(--muted-text)]">Search by product name, model or SKU. Product details and price fill automatically.</p></div>
      <div className="mt-3 space-y-3">{selected.map((row)=>{
        const rowControls = saleBuilderRowControlState(row, Boolean(initialSale));
        return <article key={row.key} className="grid gap-2 rounded-xl border p-3 lg:grid-cols-[2fr_1fr_.6fr_.8fr_.7fr_.7fr_auto]">
        <SaleProductPicker
          products={products}
          selectedProduct={row.product}
          locked={rowControls.productLocked}
          onClear={() => update(row.key, { product_id:"", variation_id:"", unit_price:"0", catalogue_price:0 })}
          onSelect={(product) => {
            const price = roundMoney(Number(product.sale_price ?? product.regular_price ?? 0));
            update(row.key, {
              product_id:product.id,
              variation_id:"",
              unit_price:String(price),
              catalogue_price:row.source_quotation_item_id ? row.catalogue_price : price,
              baseline_unit_price:row.source_quotation_item_id ? row.baseline_unit_price : price,
              baseline_line_discount:row.source_quotation_item_id ? row.baseline_line_discount : 0,
            });
          }}
        />
        <label className="text-xs font-semibold">Variation<select value={row.variation_id} disabled={rowControls.variationLocked} onChange={(event)=>{const variation=variations.find((item)=>item.id===event.target.value),price=roundMoney(Number(variation?.sale_price??variation?.regular_price??row.catalogue_price));update(row.key,{variation_id:event.target.value,unit_price:String(price),catalogue_price:row.source_quotation_item_id?row.catalogue_price:price,baseline_unit_price:row.source_quotation_item_id?row.baseline_unit_price:price})}} className={field}><option value="">None</option>{variations.filter((item)=>item.product_id===row.product_id).map((item)=><option key={item.id} value={item.id}>{item.name||item.sku}</option>)}</select></label>
        <div className="min-w-0 text-xs font-semibold">
          <label>Qty<input type="number" min="1" max={row.available} step="1" value={row.quantity} onChange={(event)=>update(row.key,{quantity:String(Math.max(1,Math.trunc(Number(event.target.value)||1)))})} className={field}/></label>
          <span aria-live="polite" className={Number(row.quantity)>row.available?"text-red-700":"text-[var(--muted-text)]"}>Available {row.available}</span>
          {canAdjustQuotationStock && row.source_quotation_item_id && row.product && warehouseId ? (
            <button type="button" onClick={() => openStockPopup(row)}
              className="mt-1 block rounded-md border border-[var(--primary)] px-1.5 py-1 text-left text-[var(--primary)]"
              title="Add or remove stock"
              aria-label={`Add / remove stock for ${row.product.name}`}>
              Adjust stock
            </button>
          ) : null}
          {blockedStockPopupRow === row.key ? <p role="status" className="mt-1 text-red-700">Allow pop-ups for this site and try again.</p> : null}
        </div>
        <label className="text-xs font-semibold">Unit BDT<input type="number" inputMode="decimal" min="0" step=".01" value={row.unit_price} onChange={(event)=>update(row.key,{unit_price:event.target.value})} onBlur={()=>update(row.key,{unit_price:String(roundMoney(Number(row.unit_price)||0))})} className={field}/></label>
        <label className="text-xs font-semibold">Discount %<input type="number" inputMode="decimal" min="0" max="100" step=".01" value={row.discount_percent} onChange={(event)=>update(row.key,{discount_percent:event.target.value,...(initialSale?{line_discount:"0"}:{})})} onBlur={()=>update(row.key,{discount_percent:String(roundMoney(Number(row.discount_percent)||0))})} className={field}/></label>
        <label className="text-xs font-semibold">Fixed discount<input type="number" inputMode="decimal" min="0" step=".01" value={row.line_discount} onChange={(event)=>update(row.key,{line_discount:event.target.value,...(initialSale?{discount_percent:"0"}:{})})} onBlur={()=>update(row.key,{line_discount:String(roundMoney(Number(row.line_discount)||0))})} className={field}/><span>Line {row.lineTotal.toFixed(2)}</span></label>
        {initialQuotation ? <label className="text-xs font-semibold">Line tax<input type="number" inputMode="decimal" min="0" step=".01" value={row.line_tax} onChange={(event)=>update(row.key,{line_tax:event.target.value})} onBlur={()=>update(row.key,{line_tax:String(roundMoney(Number(row.line_tax)||0))})} className={field}/></label> : null}
        <button type="button" disabled={!rowControls.removable || rows.length===1} onClick={()=>setRows((current)=>current.filter((item)=>item.key!==row.key))} className="self-center rounded-lg border px-3 py-2 disabled:opacity-40">Remove</button>
        {(Number(row.unit_price)!==row.baseline_unit_price||row.discount!==row.baseline_line_discount)?<label className="text-xs font-semibold lg:col-span-full">Adjustment reason<input value={row.reason} onChange={(event)=>update(row.key,{reason:event.target.value})} required className={field}/></label>:null}
      </article>})}</div>
      <button type="button" onClick={()=>setRows((current)=>[...current,createBlankSaleBuilderRow(()=>crypto.randomUUID(),defaultQuotationReason)])} className="mt-3 rounded-lg border px-4 py-2 font-semibold">+ Add product</button>
    </section>
    <section className="grid gap-3 rounded-xl border bg-[var(--surface)] p-4 md:grid-cols-3">
      <label className="text-sm">Order discount<input name="discount_amount" type="number" min="0" step=".01" value={discountAmount} disabled={Boolean(initialSale)} onChange={(event)=>setDiscountAmount(event.target.value)} className={field}/></label>
      <label className="text-sm">Shipping charge<input name="shipping_amount" type="number" min="0" step=".01" value={shippingAmount} disabled={Boolean(initialSale)} onChange={(event)=>setShippingAmount(event.target.value)} className={field}/></label>
      <label className="text-sm">Installation/service<input name="service_amount" type="number" min="0" step=".01" value={serviceAmount} disabled={Boolean(initialSale)} onChange={(event)=>setServiceAmount(event.target.value)} className={field}/></label>
      <label className="text-sm">VAT/tax<input name="tax_amount" type="number" min="0" step=".01" value={taxAmount} disabled={Boolean(initialSale)} onChange={(event)=>setTaxAmount(event.target.value)} className={field}/></label>
      <label className="text-sm md:col-span-2">Discount reason<input name="discount_reason" value={discountReason} disabled={Boolean(initialSale)} onChange={(event)=>setDiscountReason(event.target.value)} className={field}/></label>
      <label className="text-sm md:col-span-3">Customer note<textarea name="customer_notes" value={customerNotes} disabled={Boolean(initialSale)} onChange={(event)=>setCustomerNotes(event.target.value)} className={field}/></label>
      <label className="text-sm md:col-span-3">Internal note<textarea name="internal_notes" value={internalNotes} disabled={Boolean(initialSale)} onChange={(event)=>setInternalNotes(event.target.value)} className={field}/></label>
      {initialSale ? <label className="text-sm font-semibold md:col-span-3">Edit reason<input name="reason" required maxLength={500} className={field}/></label> : null}
      <div className="md:col-span-3 text-right text-xl font-bold">Items after line discounts: {subtotal.toFixed(2)} BDT</div>
    </section>
    <div className="flex justify-end"><button disabled={!customerId || !submission.items.length} className="rounded-lg bg-[var(--primary)] px-5 py-3 font-bold text-[var(--primary-foreground)] disabled:cursor-not-allowed disabled:opacity-50">{initialSale ? "Save Changes" : "Create draft sale"}</button></div>
  </form>;
}
