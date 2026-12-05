import { formatReceiptMethodForAccounting } from "@/lib/sales/payment-accounting";

export type CashbookStatementEntry = {
  id: string;
  transactionType: "income" | "expense";
  amount: number;
  paymentMethod: "cash" | "bank" | "mfs";
  transactionAt: string;
  description: string;
  remark: string;
  sourcePaymentMethod: string | null;
  salePaymentId: string | null;
  journalEntryNumber: string | null;
};

export const money = (value: number) => {
  const [whole, decimal] = Number(value || 0).toFixed(2).split(".");
  return `৳ ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${decimal}`;
};
const dhakaTime = (value: string) => {
  const date = new Date(new Date(value).getTime() + 6 * 60 * 60 * 1000);
  const hour = date.getUTCHours();
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  return `${String(hour % 12 || 12).padStart(2, "0")}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
};

export function CashbookStatement({
  selectedDate,
  entries,
  summary,
  statementGeneratedAt,
  closedAt,
  showReference = false,
  printable = false,
}: {
  selectedDate: string;
  entries: CashbookStatementEntry[];
  summary: { opening: number; income: number; expense: number; closing: number };
  statementGeneratedAt?: string;
  closedAt?: string | null;
  showReference?: boolean;
  printable?: boolean;
}) {
  const incomeEntries = entries.filter((entry) => entry.transactionType === "income");
  const expenseEntries = entries.filter((entry) => entry.transactionType === "expense");
  return (
    <article className={`${printable ? "cashbook-print-sheet mt-5 p-5 sm:p-7" : "p-3 sm:p-4"} rounded-xl border border-slate-300 bg-white text-slate-950`}>
      {printable ? <header className="cashbook-company-header hidden border-b-2 border-slate-800 pb-4 text-center print:block">
        <h2 className="text-2xl font-black tracking-wide">Shenzhen Energy &amp; Networks</h2>
        <p className="mt-2 text-xs leading-5">House 67, Level 3, Laboratory Road, New Elephant Road</p>
        <p className="text-xs leading-5">Behind Multiplan Center, Dhaka 1205, Bangladesh</p>
      </header> : null}

      <header className="border-b border-slate-700 py-3 text-center">
        <h3 className="text-xl font-black">DAILY CASH STATEMENT</h3>
        <p className="mt-1 text-xs">Date: {selectedDate}{statementGeneratedAt ? ` · Generated: ${statementGeneratedAt.replace("T", " ")}` : ""} · Asia/Dhaka {closedAt ? `· Closed ${dhakaTime(closedAt)}` : ""}</p>
      </header>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <StatementTable title="INCOME (আয় সমূহ)" entries={incomeEntries} emptyLabel="No income" showReference={showReference} />
        <StatementTable title="EXPENSE (ব্যয় / খরচ সমূহ)" entries={expenseEntries} emptyLabel="No expense" showReference={showReference} />
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-slate-300 text-sm">
        <StatementTotal label="Previous Cash Balance (পূর্বের ক্যাশ)" value={summary.opening} />
        <StatementTotal label="(+) Total Income (আজকের মোট আয়)" value={summary.income} />
        <StatementTotal label="(-) Total Expense (আজকের মোট খরচ)" value={summary.expense} />
        <StatementTotal label="Closing Cash Balance (আজকের সমাপনী ব্যালেন্স)" value={summary.closing} closing />
      </div>

      {printable ? <div className="cashbook-signatures mt-12 grid grid-cols-2 gap-12 text-center text-xs">
        <div><div className="mx-auto mb-2 w-36 border-t border-dashed border-slate-700" />প্রস্তুতকারীর স্বাক্ষর</div>
        <div><div className="mx-auto mb-2 w-36 border-t border-dashed border-slate-700" />অনুমোদনকারীর স্বাক্ষর</div>
      </div> : null}
    </article>
  );
}

function StatementTable({ title, entries, emptyLabel, showReference }: { title: string; entries: CashbookStatementEntry[]; emptyLabel: string; showReference: boolean }) {
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300">
      <h4 className="bg-slate-100 p-2 text-center text-sm font-black">{title}</h4>
      <table className="w-full text-xs">
        <thead><tr className="border-t bg-slate-50"><th className="p-2 text-left">খাত / বিবরণ</th>{showReference ? <th className="text-left">Reference</th> : null}<th className="text-left">মেথড</th><th className="pr-2 text-right">পরিমাণ (৳)</th></tr></thead>
        <tbody>
          {entries.map((entry) => <tr key={entry.id} className="border-t"><td className="p-2"><strong>{entry.description}</strong><span className="ml-2 text-[10px] text-slate-500">{dhakaTime(entry.transactionAt)}</span>{entry.remark ? <p className="mt-1 text-[11px] text-slate-600">{entry.remark}</p> : null}{entry.salePaymentId ? <p className="mt-1 text-[10px] font-semibold text-emerald-700">Auto Sales · {entry.journalEntryNumber || "Posted journal"} · Payment {entry.salePaymentId.slice(0, 8)}</p> : null}</td>{showReference ? <td>{entry.journalEntryNumber || (entry.salePaymentId ? `Payment ${entry.salePaymentId.slice(0, 8)}` : "—")}</td> : null}<td>{formatReceiptMethodForAccounting(entry.sourcePaymentMethod, entry.paymentMethod)}</td><td className="pr-2 text-right font-bold">{money(entry.amount)}</td></tr>)}
          {!entries.length ? <tr className="border-t"><td colSpan={showReference ? 4 : 3} className="p-3 text-center text-slate-500">{emptyLabel}</td></tr> : null}
        </tbody>
        <tfoot><tr className="border-t bg-slate-50 font-black"><td colSpan={showReference ? 3 : 2} className="p-2">Total</td><td className="pr-2 text-right">{money(total)}</td></tr></tfoot>
      </table>
    </div>
  );
}

function StatementTotal({ label, value, closing = false }: { label: string; value: number; closing?: boolean }) {
  return <div className={`flex items-center justify-between border-b p-3 last:border-b-0 ${closing ? "bg-slate-800 font-black text-white" : "font-bold"}`}><span>{label}</span><span>{money(value)}</span></div>;
}
