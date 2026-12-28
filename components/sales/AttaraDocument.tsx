import Image from 'next/image';
import {PrintDocumentButton} from './PrintDocumentButton';
import styles from './AttaraDocument.module.css';

type Seller = {company:string; address:string; phone:string; whatsapp:string; email:string};
type Doc = {document_number:string; document_type:string; created_at:string; status:string; snapshot:{
  order: {order_number:string; shipping_address_snapshot:Record<string,string>; billing_identity_snapshot:Record<string,string>;
    subtotal:number; shipping_amount:number; tax_amount:number; discount_amount:number; total_amount:number};
  items: {id:string; product_name_snapshot:string; sku_snapshot:string; quantity:number; unit_price:number; line_total:number}[];
}};
const taka=(value:number)=>Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});

export function AttaraDocument({doc,seller}:{doc:Doc;seller:Seller}){
  const {order,items}=doc.snapshot;
  const ship=order.shipping_address_snapshot||{}, buyer=order.billing_identity_snapshot||{};
  const invoice=doc.document_type==='invoice';
  const title=invoice?'Invoice':'Delivery challan';
  return <main className={styles.paper}>
    <div className="mb-5 flex justify-end print:hidden"><PrintDocumentButton fileName={doc.document_number}/></div>
    <header>
      <div><strong><Image src="/brand/al-attara.svg" width={36} height={44} style={{height:"auto"}} unoptimized alt=""/>Al Attara</strong><b>{seller.company}</b>
        <div>{seller.address}</div><div>{seller.phone} · {seller.email}</div>
        {seller.whatsapp && <div>WhatsApp {seller.whatsapp}</div>}</div>
      <div><h1>{title}</h1><b>{doc.document_number}</b>
        <div>{new Date(doc.created_at).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'long'})}</div>
        <div>{order.order_number}</div></div>
    </header>
    {doc.status!=='generated' && <b>Archived revision · {doc.status}</b>}
    <section>
      <div><small>{invoice?'Billed to':'Customer'}</small><b>{buyer.company_name||buyer.full_name||ship.recipient_name}</b>
        {buyer.company_name && <div>{buyer.full_name}</div>}<div>{buyer.email}</div><div>{buyer.phone}</div></div>
      <div><small>Deliver to</small><b>{ship.recipient_name}</b>
        <div>{[ship.address_line_1,ship.address_line_2,ship.area,ship.city,ship.region,ship.postal_code].filter(Boolean).join(', ')}</div>
        <div>{[ship.phone,ship.alternate_phone].filter(Boolean).join(' · ')}</div>
        {!invoice && ship.delivery_instructions && <div>{ship.delivery_instructions}</div>}</div>
    </section>
    <table><thead><tr><th>Product</th><th>Qty</th>{invoice&&<><th>Unit (৳)</th><th>Total (৳)</th></>}</tr></thead>
      <tbody>{items.map(item=><tr key={item.id}><td><b>{item.product_name_snapshot}</b><span>{item.sku_snapshot}</span></td>
        <td>{item.quantity}</td>{invoice&&<><td>{taka(item.unit_price)}</td><td>{taka(item.line_total)}</td></>}</tr>)}</tbody></table>
    {invoice ? <div className={styles.summary}>
      <div>Subtotal <span>{taka(order.subtotal)}</span></div>
      {Number(order.discount_amount)>0&&<div>Discount <span>−{taka(order.discount_amount)}</span></div>}
      <div>Delivery <span>{taka(order.shipping_amount)}</span></div>
      {Number(order.tax_amount)>0&&<div>Tax <span>{taka(order.tax_amount)}</span></div>}
      <div>Paid via EPS <span>৳{taka(order.total_amount)}</span></div>
    </div> : <><b>Total units · {items.reduce((count,i)=>count+Number(i.quantity),0)}</b>
      <section className={styles.signatures}><div>Dispatched by</div><div>Received by · Signature &amp; date</div></section></>}
    <footer>{seller.company} · {seller.phone} · {seller.email}</footer>
  </main>;
}
