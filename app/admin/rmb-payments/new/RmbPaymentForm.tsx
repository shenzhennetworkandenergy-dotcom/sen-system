"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import {
  createRmbCurrencyAction,
  createRmbCustomerAction,
  createRmbPaymentAction,
  createRmbPaymentMethodAction,
  saveRmbCustomerPreferenceAction,
  type RmbCurrencyActionState,
  type RmbCustomerActionState,
  type RmbCustomerPreferenceActionState,
  type RmbMethodActionState,
  type RmbPaymentFormState,
  type RmbPaymentFormValues,
} from "@/app/admin/rmb-payments/actions";
import { BasicCustomerFields } from "@/components/customers/BasicCustomerFields";
import { customerOptionLabel, customerPrimaryName, customerSecondaryLabel, filterCustomerOptions } from "@/lib/customers/search";
import { formatRmbForeignAmount, normalizeBdt, quoteRmb } from "@/lib/rmb-payments/calculations";
import type { RmbAdminCustomerOption, RmbCurrencyOption, RmbPaymentMethodOption, RmbPaymentMethodType } from "@/lib/rmb-payments/data";

const blankValues: RmbPaymentFormValues = {
  customer_id: "",
  customer_query: "",
  foreign_currency: "RMB",
  foreign_amount: "",
  agreed_bdt_rate: "",
  extra_service_applied: false,
  service_percentage: "",
  customer_payment_date: "",
  customer_payment_method_id: "",
  customer_payment_reference: "",
  customer_payment_note: "",
  payee_organization: "",
  payee_name: "",
  payee_address: "",
  payee_phone: "",
  payee_account_details: "",
  china_payment_method_id: "",
  china_destination_type: "",
  china_bank_name: "",
  china_account_name: "",
  china_account_number: "",
  china_bank_branch: "",
  china_bank_code: "",
  china_wallet_id: "",
  china_cash_recipient_name: "",
  china_cash_recipient_contact: "",
  china_cash_instruction_note: "",
  note: "",
};

const initialFormState: RmbPaymentFormState = { error: "", values: blankValues };
const initialCustomerState: RmbCustomerActionState = { status: "idle", message: "", customer: null };
const initialCurrencyState: RmbCurrencyActionState = { status: "idle", message: "", currency: null };
const initialMethodState: RmbMethodActionState = { status: "idle", message: "", method: null };
const initialPreferenceState: RmbCustomerPreferenceActionState = { status: "idle", message: "", customerId: "", servicePercentage: null };
const inputClass = "mt-1 w-full rounded-lg border px-3 py-2 font-normal";

function MethodMessage({ state }: { state: RmbMethodActionState }) {
  return state.message ? <p className={`mt-2 text-sm ${state.status === "error" ? "text-red-700" : "text-emerald-700"}`}>{state.message}</p> : null;
}

export function RmbPaymentForm({
  customers: initialCustomers,
  currencies: initialCurrencies,
  methods: initialMethods,
  activeRates,
}: {
  customers: RmbAdminCustomerOption[];
  currencies: RmbCurrencyOption[];
  methods: RmbPaymentMethodOption[];
  activeRates: Record<string, string>;
}) {
  const defaultCurrency = initialCurrencies.find((item) => item.code === "RMB")?.code || initialCurrencies[0]?.code || "";
  const [values, setValues] = useState({
    ...blankValues, foreign_currency: defaultCurrency, agreed_bdt_rate: activeRates[defaultCurrency] ?? "",
  });
  // A null budget means the user last edited the foreign amount. Keep that side
  // fixed when the rate, selected customer or service percentage changes.
  const [budget, setBudget] = useState<string | null>(null);
  const [editingBdt, setEditingBdt] = useState(false);
  const [customers, setCustomers] = useState(initialCustomers);
  const [currencies, setCurrencies] = useState(initialCurrencies);
  const [methods, setMethods] = useState(initialMethods);
  const [formState, formAction, pending] = useActionState(createRmbPaymentAction, initialFormState);
  const [customerState, customerAction, customerPending] = useActionState(
    async (state: RmbCustomerActionState, form: FormData) => {
      const result = await createRmbCustomerAction(state, form);
      if (result.customer) {
        const customer = { ...result.customer, service_percentage: null };
        setCustomers((current) => [customer, ...current.filter((item) => item.id !== customer.id)]);
        chooseCustomer(customer);
      }
      return result;
    }, initialCustomerState,
  );
  const [currencyState, currencyAction, currencyPending] = useActionState(
    async (state: RmbCurrencyActionState, form: FormData) => {
      const result = await createRmbCurrencyAction(state, form);
      const currency = result.currency;
      if (currency) {
        setCurrencies((current) => [...current.filter((item) => item.code !== currency.code), currency].sort((a, b) => a.code.localeCompare(b.code)));
        setValues((current) => ({ ...current, foreign_currency: currency.code, agreed_bdt_rate: "" }));
      }
      return result;
    }, initialCurrencyState,
  );
  function addMethod(destination: "customer" | "china") {
    return async (state: RmbMethodActionState, form: FormData) => {
      const result = await createRmbPaymentMethodAction(state, form);
      const method = result.method;
      if (method) {
        setMethods((current) => [...current.filter((item) => item.id !== method.id), method]);
        setValues((current) => destination === "customer"
          ? { ...current, customer_payment_method_id: method.id }
          : { ...current, china_payment_method_id: method.id, china_destination_type: method.method_type });
      }
      return result;
    };
  }
  const [customerMethodState, customerMethodAction, customerMethodPending] = useActionState(addMethod("customer"), initialMethodState);
  const [chinaMethodState, chinaMethodAction, chinaMethodPending] = useActionState(addMethod("china"), initialMethodState);
  const [preferenceState, preferenceAction, preferencePending] = useActionState(
    async (state: RmbCustomerPreferenceActionState, form: FormData) => {
      const nextState = await saveRmbCustomerPreferenceAction(state, form);
      if (nextState.status === "success" && nextState.customerId) {
        setCustomers((current) => current.map((customer) => customer.id === nextState.customerId
          ? { ...customer, service_percentage: nextState.servicePercentage }
          : customer));
      }
      return nextState;
    },
    initialPreferenceState,
  );

  const suggestions = useMemo(
    () => filterCustomerOptions(customers, values.customer_query) as RmbAdminCustomerOption[],
    [customers, values.customer_query],
  );
  const selectedCustomer = customers.find((customer) => customer.id === values.customer_id) ?? null;
  const customerMethods = methods.filter((method) => ["CUSTOMER_PAYMENT", "BOTH"].includes(method.context));
  const chinaMethods = methods.filter((method) => ["CHINA_PAYMENT", "BOTH"].includes(method.context));
  const chinaMethod = chinaMethods.find((method) => method.id === values.china_payment_method_id) ?? null;
  const activeRate = activeRates[values.foreign_currency];
  const quote = quoteRmb(
    budget === null ? { foreign: values.foreign_amount } : { bdt: budget },
    values.agreed_bdt_rate,
    values.extra_service_applied ? values.service_percentage : null,
  );
  const foreignAmount = budget === null ? values.foreign_amount : quote?.foreign ?? "";
  const payable = budget ?? quote?.payable ?? "";
  const displayPayable = !editingBdt && quote
    ? quote.payable.replace(/\B(?=(\d{3})+\.)/g, ",")
    : payable;
  const amountError = budget && !normalizeBdt(budget)
    ? "Enter a positive BDT amount with up to two decimal places."
    : !quote && (budget || foreignAmount) && values.agreed_bdt_rate && (!values.extra_service_applied || values.service_percentage)
      ? "Check the amount, rate and service charge. The total must match to the poisha."
      : "";

  function update<K extends keyof RmbPaymentFormValues>(key: K, value: RmbPaymentFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function chooseChinaMethod(methodId: string) {
    const selected = chinaMethods.find((method) => method.id === methodId);
    setValues((current) => ({
      ...current,
      china_payment_method_id: methodId,
      china_destination_type: selected?.method_type || "",
    }));
  }

  function chooseCustomer(customer: RmbAdminCustomerOption) {
    const savedPercentage = customer.service_percentage;
    setValues((current) => ({
      ...current,
      customer_id: customer.id,
      customer_query: customerOptionLabel(customer),
      extra_service_applied: savedPercentage !== null,
      service_percentage: savedPercentage === null ? "" : String(savedPercentage),
    }));
  }

  return <div className="space-y-5">
    <form action={formAction} className="space-y-5 rounded-xl border bg-[var(--surface)] p-5">
      {formState.error ? <p aria-live="polite" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">{formState.error}</p> : null}

      <section>
        <h2 className="mb-3 text-lg font-bold">Customer and amount</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="relative md:col-span-2">
            <label className="font-semibold">Search existing customer
              <input name="customer_query" className={inputClass} autoComplete="off" value={values.customer_query} onChange={(event) => {
                update("customer_query", event.target.value);
                update("customer_id", "");
                update("extra_service_applied", false);
                update("service_percentage", "");
              }} placeholder="Name, company, email or phone" required />
            </label>
            <input type="hidden" name="customer_id" value={values.customer_id} />
            {values.customer_query.trim() && !selectedCustomer && suggestions.length ? <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border bg-white shadow-lg">
              {suggestions.map((customer) => <button key={customer.id} type="button" className="block w-full border-b px-3 py-2 text-left last:border-b-0 hover:bg-slate-50" onClick={() => chooseCustomer(customer)}>
                <strong className="block">{customerPrimaryName(customer)}</strong>
                <span className="text-sm text-[var(--muted)]">{customerSecondaryLabel(customer)}</span>
              </button>)}
            </div> : null}
            {selectedCustomer ? <p className="mt-2 text-sm text-emerald-700">Selected: {customerOptionLabel(selectedCustomer)}</p> : null}
          </div>
          <label className="font-semibold">Currency
            <select name="foreign_currency" required className={inputClass} value={values.foreign_currency} onChange={(event) => {
              const code = event.target.value;
              setValues((current) => ({ ...current, foreign_currency: code, agreed_bdt_rate: activeRates[code] ?? "" }));
            }}>
              {currencies.map((currency) => <option key={currency.code} value={currency.code}>{currency.code} · {currency.name} ({currency.symbol})</option>)}
            </select>
          </label>
          <label className="font-semibold">Foreign amount
            <input name="foreign_amount" type="number" min="0.000001" step="0.000001" inputMode="decimal" required
              placeholder="0.00" className={inputClass} value={foreignAmount} onChange={(event) => {
                setBudget(null);
                update("foreign_amount", event.target.value);
              }} />
          </label>
          <label className="font-semibold">Agreed BDT rate
            <input name="agreed_bdt_rate" type="number" min="0.000001" step="0.000001" inputMode="decimal" required
              placeholder="Enter a rate" className={inputClass} value={values.agreed_bdt_rate}
              onChange={(event) => update("agreed_bdt_rate", event.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-2 self-end pb-2 text-sm">
            {activeRate ? <>
              <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
                Active rate · 1 {values.foreign_currency} = {activeRate} BDT
              </span>
              {Number(values.agreed_bdt_rate) !== Number(activeRate) ?
                <button type="button" className="font-semibold text-blue-700 underline dark:text-blue-300"
                  onClick={() => update("agreed_bdt_rate", activeRate)}>Use active rate</button>
                : <span className="text-[var(--muted)]">Editable for this job</span>}
            </> : <span className="text-amber-800 dark:text-amber-300">No active rate. Enter the agreed rate for this job.</span>}
          </div>
          <div className="rounded-lg border bg-slate-50 p-4 md:col-span-2">
            <label className="flex items-center gap-2 font-semibold"><input name="extra_service_applied" type="checkbox" checked={values.extra_service_applied} onChange={(event) => update("extra_service_applied", event.target.checked)} />Apply extra service charge</label>
            {values.extra_service_applied ? <label className="mt-3 block font-semibold">Service percentage<input name="service_percentage" type="number" min="0.0001" max="100" step="0.0001" required className={inputClass} value={values.service_percentage} onChange={(event) => update("service_percentage", event.target.value)} /></label> : null}
            {selectedCustomer?.service_percentage !== null && selectedCustomer?.service_percentage !== undefined ? <p className="mt-2 text-sm text-[var(--muted)]">Customer default: {selectedCustomer.service_percentage}%</p> : <p className="mt-2 text-sm text-[var(--muted)]">No saved customer default.</p>}
          </div>
          <div className="rounded-xl bg-slate-900 p-4 text-white md:col-span-2">
            <div className="grid items-center gap-4 md:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="bdt-payable" className="text-xs font-semibold uppercase tracking-wide text-slate-200">Calculated BDT payable</label>
                <div className="mt-2 flex items-center rounded-lg border border-slate-500 bg-slate-800 pl-3 focus-within:border-sky-300">
                  <span className="mr-3 font-bold text-sky-200">BDT</span>
                  <input id="bdt-payable" name="calculated_bdt_payable" type="text" inputMode="decimal" required
                    autoComplete="off" maxLength={40} placeholder="0.00" aria-describedby="bdt-help"
                    aria-invalid={!!amountError} className="min-w-0 flex-1 rounded-lg px-3 py-2 text-xl font-bold tabular-nums"
                    value={displayPayable} onFocus={(event) => event.currentTarget.select()} onBlur={() => setEditingBdt(false)}
                    onChange={(event) => {
                      setEditingBdt(true);
                      setBudget(event.target.value);
                    }} />
                </div>
                <p id="bdt-help" className="mt-2 text-sm text-slate-300">
                  Enter a BDT total here to calculate the foreign amount{values.extra_service_applied ? " after service charges" : ""}.
                </p>
              </div>
              <div aria-live="polite" className="min-w-0 text-sm">
                {amountError ? <p className="text-amber-200">{amountError}</p> : quote ?
                  <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1 text-right tabular-nums">
                    <dt className="text-left text-slate-300">Base {values.foreign_currency}</dt>
                    <dd className="break-all text-lg font-bold text-sky-200">{formatRmbForeignAmount(quote.foreign)}</dd>
                    {values.extra_service_applied && <>
                      <dt className="text-left text-slate-300">Extra {values.service_percentage}%</dt>
                      <dd className="break-all">{Number(quote.service).toLocaleString("en-US", { maximumFractionDigits: 12 })}</dd>
                      <dt className="text-left text-slate-300">Adjusted {values.foreign_currency}</dt>
                      <dd className="break-all">{Number(quote.adjusted).toLocaleString("en-US", { maximumFractionDigits: 12 })}</dd>
                    </>}
                  </dl> : <p className="text-slate-300">Enter an amount in either currency and a rate to see the conversion.</p>}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">Customer payment information</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="font-semibold">Bangladesh payment method
            <select name="customer_payment_method_id" className={inputClass} value={values.customer_payment_method_id} onChange={(event) => update("customer_payment_method_id", event.target.value)}>
              <option value="">Select when known</option>
              {customerMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
            </select>
          </label>
          <label className="font-semibold">Payment date<input name="customer_payment_date" type="date" className={inputClass} value={values.customer_payment_date} onChange={(event) => update("customer_payment_date", event.target.value)} /></label>
          <label className="font-semibold">Payment reference<input name="customer_payment_reference" className={inputClass} value={values.customer_payment_reference} onChange={(event) => update("customer_payment_reference", event.target.value)} /></label>
          <label className="font-semibold">Payment note<textarea name="customer_payment_note" className={inputClass} value={values.customer_payment_note} onChange={(event) => update("customer_payment_note", event.target.value)} /></label>
        </div>
        <p className="mt-2 text-sm text-[var(--muted)]">Payment evidence is uploaded on the job detail before marking Customer Paid.</p>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">China payee snapshot</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="font-semibold">Payee organization<input name="payee_organization" className={inputClass} value={values.payee_organization} onChange={(event) => update("payee_organization", event.target.value)} /></label>
          <label className="font-semibold">Payee name<input name="payee_name" className={inputClass} value={values.payee_name} onChange={(event) => update("payee_name", event.target.value)} /></label>
          <label className="font-semibold">Payee phone<input name="payee_phone" className={inputClass} value={values.payee_phone} onChange={(event) => update("payee_phone", event.target.value)} /></label>
          <label className="font-semibold">Payee address<textarea name="payee_address" className={inputClass} value={values.payee_address} onChange={(event) => update("payee_address", event.target.value)} /></label>
          <label className="font-semibold md:col-span-2">General account/instruction details<textarea name="payee_account_details" className={inputClass} value={values.payee_account_details} onChange={(event) => update("payee_account_details", event.target.value)} /></label>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">China payment destination</h2>
        <label className="block font-semibold">China payment method
          <select name="china_payment_method_id" required className={inputClass} value={values.china_payment_method_id} onChange={(event) => chooseChinaMethod(event.target.value)}>
            <option value="">Select China payment method</option>
            {chinaMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
          </select>
        </label>
        <input type="hidden" name="china_destination_type" value={values.china_destination_type} />
        {chinaMethod?.method_type === "BANK" ? <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="font-semibold">Bank name<input required name="china_bank_name" className={inputClass} value={values.china_bank_name} onChange={(event) => update("china_bank_name", event.target.value)} /></label>
          <label className="font-semibold">Account name<input required name="china_account_name" className={inputClass} value={values.china_account_name} onChange={(event) => update("china_account_name", event.target.value)} /></label>
          <label className="font-semibold">Account number<input required name="china_account_number" className={inputClass} value={values.china_account_number} onChange={(event) => update("china_account_number", event.target.value)} /></label>
          <label className="font-semibold">Branch<input required name="china_bank_branch" className={inputClass} value={values.china_bank_branch} onChange={(event) => update("china_bank_branch", event.target.value)} /></label>
          <label className="font-semibold">SWIFT / bank code<input required name="china_bank_code" className={inputClass} value={values.china_bank_code} onChange={(event) => update("china_bank_code", event.target.value)} /></label>
        </div> : null}
        {chinaMethod && ["WECHAT", "ALIPAY"].includes(chinaMethod.method_type) ? <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="font-semibold">{chinaMethod.method_type === "WECHAT" ? "WeChat" : "Alipay"} ID / phone<input required name="china_wallet_id" className={inputClass} value={values.china_wallet_id} onChange={(event) => update("china_wallet_id", event.target.value)} /></label>
          <label className="font-semibold">QR image<input required name="china_destination_qr" type="file" accept="image/*" className={inputClass} /></label>
        </div> : null}
        {chinaMethod?.method_type === "CASH" ? <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="font-semibold">Recipient name<input required name="china_cash_recipient_name" className={inputClass} value={values.china_cash_recipient_name} onChange={(event) => update("china_cash_recipient_name", event.target.value)} /></label>
          <label className="font-semibold">Recipient contact<input name="china_cash_recipient_contact" className={inputClass} value={values.china_cash_recipient_contact} onChange={(event) => update("china_cash_recipient_contact", event.target.value)} /></label>
          <label className="font-semibold md:col-span-2">Cash instruction note<textarea name="china_cash_instruction_note" className={inputClass} value={values.china_cash_instruction_note} onChange={(event) => update("china_cash_instruction_note", event.target.value)} /></label>
        </div> : null}
        <p className="mt-3 text-sm text-[var(--muted)]">Actual China payment date, reference and evidence are recorded later when the job reaches China Payment Pending.</p>
      </section>

      <label className="block font-semibold">Internal note<textarea name="note" className={inputClass} value={values.note} onChange={(event) => update("note", event.target.value)} /></label>
      <div className="flex gap-3">
        <button disabled={pending || !quote} className="rounded-lg bg-[var(--primary)] px-5 py-2 font-semibold text-white disabled:opacity-60">{pending ? "Creating…" : "Create RMB Job"}</button>
        <Link href="/admin/rmb-payments" className="rounded-lg border px-5 py-2 font-semibold">Cancel</Link>
      </div>
    </form>

    <form action={preferenceAction} className="rounded-xl border bg-[var(--surface)] p-5">
      <h2 className="text-lg font-bold">Customer RMB default</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Saving or removing the default does not change this transaction unless you select the customer again.</p>
      <input type="hidden" name="customer_id" value={values.customer_id} />
      <input type="hidden" name="service_percentage" value={values.service_percentage} />
      {preferenceState.message ? <p className={`mt-3 text-sm ${preferenceState.status === "error" ? "text-red-700" : "text-emerald-700"}`}>{preferenceState.message}</p> : null}
      <div className="mt-3 flex flex-wrap gap-3">
        <button name="operation" value="save" disabled={preferencePending || !selectedCustomer || !values.extra_service_applied || !values.service_percentage} className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50">{selectedCustomer?.service_percentage === null ? "Save as Customer Default" : "Update Customer Default"}</button>
        <button name="operation" value="remove" disabled={preferencePending || !selectedCustomer || selectedCustomer.service_percentage === null} className="rounded-lg border border-red-200 px-4 py-2 font-semibold text-red-700 disabled:opacity-50">Remove Customer Default</button>
      </div>
    </form>

    <div className="grid gap-5 lg:grid-cols-2">
      <form action={currencyAction} className="rounded-xl border bg-[var(--surface)] p-5"><h2 className="text-lg font-bold">Add currency</h2><div className="mt-3 grid gap-3 sm:grid-cols-3"><input name="code" required maxLength={5} className={inputClass} placeholder="Code" /><input name="name" required className={inputClass} placeholder="Name" /><input name="symbol" required className={inputClass} placeholder="Symbol" /></div>{currencyState.message ? <p className={`mt-2 text-sm ${currencyState.status === "error" ? "text-red-700" : "text-emerald-700"}`}>{currencyState.message}</p> : null}<button disabled={currencyPending} className="mt-3 rounded-lg border px-4 py-2 font-semibold">{currencyPending ? "Adding…" : "Add Currency"}</button></form>
      <form action={customerAction} className="rounded-xl border bg-[var(--surface)] p-5"><h2 className="text-lg font-bold">Add shared customer</h2><div className="mt-3 grid gap-3 md:grid-cols-2"><BasicCustomerFields fieldClassName={inputClass} addressClassName={`${inputClass} md:col-span-2`} /></div>{customerState.message ? <p className={`mt-2 text-sm ${customerState.status === "error" ? "text-red-700" : "text-emerald-700"}`}>{customerState.message}</p> : null}<button disabled={customerPending} className="mt-3 rounded-lg border px-4 py-2 font-semibold">{customerPending ? "Adding…" : "Add Customer"}</button></form>
      <form action={customerMethodAction} className="rounded-xl border bg-[var(--surface)] p-5"><h2 className="text-lg font-bold">Add Bangladesh payment method</h2><div className="mt-3 grid gap-3 sm:grid-cols-3"><input name="name" required className={inputClass} placeholder="Method name" /><select name="context" className={inputClass}><option value="CUSTOMER_PAYMENT">Customer payment</option><option value="BOTH">Both</option></select><select name="method_type" className={inputClass}><option value="OTHER">Other</option><option value="BANK">Bank</option><option value="CASH">Cash</option></select></div><MethodMessage state={customerMethodState} /><button disabled={customerMethodPending} className="mt-3 rounded-lg border px-4 py-2 font-semibold">{customerMethodPending ? "Adding…" : "Add Method"}</button></form>
      <form action={chinaMethodAction} className="rounded-xl border bg-[var(--surface)] p-5"><h2 className="text-lg font-bold">Add China payment method</h2><div className="mt-3 grid gap-3 sm:grid-cols-3"><input name="name" required className={inputClass} placeholder="Method name" /><select name="context" className={inputClass}><option value="CHINA_PAYMENT">China payment</option><option value="BOTH">Both</option></select><select name="method_type" className={inputClass}>{(["BANK", "WECHAT", "ALIPAY", "CASH", "OTHER"] as RmbPaymentMethodType[]).map((type) => <option key={type} value={type}>{type}</option>)}</select></div><MethodMessage state={chinaMethodState} /><button disabled={chinaMethodPending} className="mt-3 rounded-lg border px-4 py-2 font-semibold">{chinaMethodPending ? "Adding…" : "Add Method"}</button></form>
    </div>
  </div>;
}
