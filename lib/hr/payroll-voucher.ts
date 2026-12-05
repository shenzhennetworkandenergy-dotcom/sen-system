export function payrollVoucherNumber(periodEnd: string, payrollId: string) {
  return `SPV-${periodEnd.replaceAll("-", "")}-${payrollId.replaceAll("-", "").slice(0, 8).toUpperCase()}`;
}
