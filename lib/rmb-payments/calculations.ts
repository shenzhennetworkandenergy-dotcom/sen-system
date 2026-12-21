// Both the foreign amount and BDT rate have six decimal places. A percentage
// with four decimal places also has six when expressed as a fraction of one.
const unit = BigInt(1_000_000);
const divisor = unit * unit * unit / BigInt(100); // foreign × rate × multiplier → poisha

function units(value: string, scale: number) {
  if (value.length > 40 || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > scale && /[1-9]/.test(fraction.slice(scale))) return null;
  return BigInt(whole + fraction.slice(0, scale).padEnd(scale, "0"));
}

function decimal(value: bigint, scale: number) {
  const digits = value.toString().padStart(scale + 1, "0");
  return digits.slice(0, -scale) + "." + digits.slice(-scale);
}

// All operands are positive. Match Postgres round(numeric, 2) at half a poisha.
function rounded(numerator: bigint, denominator: bigint) {
  return (numerator + denominator / BigInt(2)) / denominator;
}

export function normalizeBdt(input: string) {
  const text = input.trim().replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));
  if (text.includes(",") && !/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(text)) return null;
  const value = units(text.replaceAll(",", ""), 2);
  return value && value.toString().length <= 20 ? decimal(value, 2) : null;
}

export function quoteRmb(
  amount: { foreign: string } | { bdt: string },
  agreedRate: string,
  servicePercentage: string | null,
) {
  const rate = units(agreedRate, 6);
  const service = servicePercentage === null ? BigInt(0) : units(servicePercentage, 4);
  if (!rate || rate.toString().length > 18 || service === null || service > unit ||
      (servicePercentage !== null && !service)) return null;
  const factor = rate * (unit + service);
  const target = "bdt" in amount ? units(normalizeBdt(amount.bdt) ?? "", 2) : null;
  const foreign = "foreign" in amount ? units(amount.foreign, 6)
    : target && rounded(target * divisor, factor);
  if (!foreign || foreign.toString().length > 20) return null;
  const payable = rounded(foreign * factor, divisor);
  // A very high rate may skip a poisha at six decimals. Never silently change the budget.
  if (!payable || payable.toString().length > 20 || (target !== null && payable !== target)) return null;
  return {
    foreign: decimal(foreign, 6),
    payable: decimal(payable, 2),
    service: decimal(foreign * service, 12),
    adjusted: decimal(foreign * (unit + service), 12),
  };
}

export function formatRmbForeignAmount(value: number | string) {
  return Number(value).toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

export function calculateRmbEstimate(
  foreignAmount: number,
  agreedRate: number,
  servicePercentage: number | null,
) {
  const baseAmount = Number.isFinite(foreignAmount) && foreignAmount > 0 ? foreignAmount : 0;
  const percentage = Number.isFinite(servicePercentage) && (servicePercentage ?? 0) > 0
    ? servicePercentage ?? 0
    : 0;
  const serviceAmount = baseAmount * percentage / 100;
  const adjustedAmount = baseAmount + serviceAmount;
  const quote = quoteRmb({ foreign: String(baseAmount) }, String(agreedRate), percentage ? String(percentage) : null);
  const payable = Number(quote?.payable ?? 0);
  return { baseAmount, serviceAmount, adjustedAmount, payable };
}
