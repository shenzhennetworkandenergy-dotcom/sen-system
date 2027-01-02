export function WaqiaUsdPrice({ cents, large = false }: { cents?: number | null; large?: boolean }) {
  return (
    <label className={large ? "block min-w-0 font-semibold text-teal-900" : "block min-w-0 text-sm font-semibold text-teal-900"}>
      Unit price (USD)
      <span className="mt-1 flex items-center rounded-lg border border-teal-400 bg-teal-50 focus-within:ring-2 focus-within:ring-teal-600">
        <span aria-hidden="true" className="px-2.5 text-teal-800">$</span>
        <input name="usd" inputMode="decimal" maxLength={11}
          pattern="(?!0([.]0{1,2})?$)(0|[1-9][0-9]{0,7})([.][0-9]{1,2})?"
          title="Enter a positive USD amount with up to two decimal places, or leave blank."
          placeholder="No price" defaultValue={cents ? (cents / 100).toFixed(2) : ""}
          className={`min-w-0 flex-1 rounded-r-lg border-l border-teal-200 bg-white font-medium tabular-nums text-slate-950 outline-none invalid:bg-red-50 ${large ? "p-3" : "p-2"}`}/>
      </span>
    </label>
  );
}
