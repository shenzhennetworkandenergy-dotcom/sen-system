import { documentBankFields, type DocumentBankDetails as BankDetails } from "@/lib/documents/bank-details";
import { routes } from "@/lib/constants/routes";

export function EditBankDetailsLink() {
  return (
    <a href={routes.adminPaymentSettings + "#bank-details"}
      className="inline-block rounded-lg border bg-white px-4 py-2 font-semibold text-indigo-900 print:hidden">
      Edit default bank details
    </a>
  );
}

export function DocumentBankDetails({ details }: { details: BankDetails }) {
  return (
    <section className="min-w-0 flex-1 break-inside-avoid border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-800">
      <h3 className="font-black uppercase tracking-wide text-indigo-900">Bank transfer details</h3>
      <dl className="mt-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1">
        {documentBankFields.filter(({ name }) => details[name]).map(({ name, label }) => (
          <div key={name} className="contents">
            <dt className="text-slate-600">{label}</dt>
            <dd className="break-words font-semibold tabular-nums">{details[name]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
