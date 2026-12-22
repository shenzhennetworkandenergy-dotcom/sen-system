"use client";

import { useState } from "react";
import { billingContact, billingFields, billingInputName, billingLimits, billingTitle, type BillingField, type BillingIdentity, type BillingRecord } from "@/lib/customers/billing";

const labels: Record<BillingField, string> = {
  company_name: "Company name", full_name: "Full name", phone: "Phone number", alternate_phone: "Alternate phone",
  email: "Billing email", address_line: "Billing address", city: "City", region: "Region / District", postal_code: "Postal code", country: "Country",
};
const input = "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100";

function ContactFields({ value, change, personal = false, phoneRequired }: {
  value: BillingIdentity; change: (identity: BillingIdentity) => void; personal?: boolean; phoneRequired?: boolean;
}) {
  const company = !!value.company_name?.trim();
  return <div className="grid min-w-0 gap-4 sm:grid-cols-2">
    {billingFields(personal).map(key => <label key={key} className={"block text-sm font-semibold " + (key === "address_line" ? "sm:col-span-2" : "")}>
      {key === "full_name" && company ? "Contact person" : labels[key]}
      <input className={input} name={billingInputName(key,personal)} value={value[key] ?? ""}
        type={key === "email" ? "email" : key.includes("phone") ? "tel" : "text"}
        required={(key === "full_name" && !company) || (key === "phone" && phoneRequired)}
        maxLength={billingLimits[key]} placeholder={key === "company_name" ? "Leave blank for an individual" : undefined}
        onChange={event => change({ ...value, [key]: event.target.value })}/>
    </label>)}
  </div>;
}

function Preview({ value, caption }: { value: BillingIdentity; caption: string }) {
  const contact = billingContact(value);
  return <section className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-sm">
    <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-slate-950 via-indigo-950 to-cyan-800 px-4 py-3 text-xs font-bold tracking-wide text-white">
      <span>{caption}</span><span className="rounded-full bg-white/15 px-2 py-1">{value.company_name?.trim() ? "Company" : "Individual"}</span>
    </div>
    <div className="space-y-1 p-4 text-sm [overflow-wrap:anywhere]">
      <p className="border-b border-indigo-200 pb-1 text-xs font-black tracking-widest text-indigo-800">BILLED TO</p>
      <p className="pt-1 text-base font-extrabold">{billingTitle(value)}</p>
      {contact && <p><strong>Contact Person</strong> · {contact}</p>}
      <p>{value.address_line || "Uses the sale address when blank"}</p>
      {value.address_line && <p>{[value.city,value.region,value.postal_code,value.country].filter(Boolean).join(", ")}</p>}
      <p>{value.phone}</p><p>{value.email}</p>
    </div>
  </section>;
}

export function BillingEditor({ record, loginEmail, authPhone }: {
  record: BillingRecord; loginEmail: string | null; authPhone: boolean;
}) {
  const [main,setMain] = useState(record.main);
  const [keepPersonal,setKeepPersonal] = useState(!!record.personal);
  const [personal,setPersonal] = useState<BillingIdentity>(() => record.personal ?? {
    ...record.main, company_name: null,
    ...(record.main.company_name ? { address_line: null, city: null, region: null, postal_code: null } : {}),
  });
  const company = !!main.company_name?.trim();
  const dual = company && keepPersonal;
  return <>
    <input type="hidden" name="revision" value={record.revision} />
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-xl font-bold">Billing identity</h2>
        <p className="mt-1 text-sm text-[var(--muted-text)]">A company name makes the company the primary customer. Clear it to bill an individual.</p>
      </div>
      <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">Admin only</span>
    </div>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(260px,1fr)]">
      <div className="space-y-5">
        <ContactFields value={main} change={setMain} phoneRequired={!!record.main.phone}/>
        {company && <div className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-slate-900">
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" name="keep_personal" className="mt-1 size-4 accent-indigo-700" checked={keepPersonal}
              onChange={e => setKeepPersonal(e.target.checked)}/>
            <span className="text-sm"><strong className="block text-base">Also allow personal purchases</strong>Choose company or personal billing for each new sale under this account.</span>
          </label>
          {dual && <ContactFields value={personal} change={setPersonal} personal/>}
        </div>}
        {record.personal && !dual && <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-950">
          <input type="checkbox" name="retire_personal" required className="mt-1"/>
          Retire the separate personal identity for future sales. Issued documents will stay unchanged.
        </label>}
      </div>
      <aside aria-live="polite" className="min-w-0 space-y-3">
        <Preview value={main} caption="Invoice preview"/>
        {dual && <Preview value={personal} caption="Personal purchase"/>}
        <div className="space-y-2 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-5 text-blue-950">
          <p className="font-bold">Same account, updated billing</p>
          <p>New invoices and receipts use the saved details. Existing copies keep their original information.</p>
          <p>Delivery addresses are managed separately below.</p>
          <p className="break-words border-t border-blue-200 pt-2">Login email stays unchanged{loginEmail ? " · " + loginEmail : ""}.</p>
          {authPhone && <p>Your login phone stays unchanged.</p>}
        </div>
      </aside>
    </div>
  </>;
}
