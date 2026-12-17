import Link from "next/link";
import type { Metadata } from "next";

import { MarketingPage } from "@/components/layout/MarketingPage";

export const metadata: Metadata = {
  title: "Order and Serial Tracking",
  description: "Open your SEN customer account to view order, shipment and assigned serial-number records.",
  robots: { index: false, follow: true },
};

const steps = [
  ["Order confirmed", "See when SEN confirms your order."],
  ["Packed", "Check whether your products are ready to leave SEN."],
  ["With the courier", "Find the carrier, tracking code and parcel updates."],
  ["Delivered", "See when the delivery is complete."],
];

export default function TrackingPage() {
  return (
    <MarketingPage eyebrow="Customer service" title="Order and serial tracking" description="Sign in to SEN and open My Orders to track a purchase through delivery.">
      <section aria-label="Delivery stages" className="mb-6 rounded-2xl bg-linear-to-br from-slate-950 via-blue-950 to-sky-800 p-5 text-white sm:p-7">
        <h2 className="text-xl font-bold !text-white">Follow your order</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([title, detail], index) => (
            <li key={title} className="rounded-xl border border-white/20 bg-white/10 p-3">
              <span aria-hidden="true" className="mb-2 inline-grid size-7 place-items-center rounded-full bg-sky-100 text-sm font-bold text-blue-950">{index + 1}</span>
              <p className="font-bold">{title}</p><p className="mt-1 text-sm text-sky-100">{detail}</p>
            </li>
          ))}
        </ol>
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/account/orders" className="rounded-2xl border border-blue-200 bg-white p-5 text-blue-950 shadow-sm hover:bg-blue-50"><h2 className="text-lg font-bold">Open My Orders →</h2><p className="mt-1 text-sm text-slate-700">Choose an order and open Shipment tracking.</p></Link>
        <Link href="/account/sales" className="rounded-2xl border border-slate-200 bg-white p-5 text-blue-950 hover:bg-slate-50"><h2 className="text-lg font-bold">Open sales history →</h2><p className="mt-1 text-sm text-slate-700">View invoices, payments and assigned serial numbers.</p></Link>
      </div>
    </MarketingPage>
  );
}
