export function moneyReceiptNumber(paymentDate: string, paymentId: string) {
  const date = paymentDate.replaceAll("-", "");
  const reference = paymentId.replaceAll("-", "").slice(0, 8).toUpperCase();
  return `MR-${date}-${reference}`;
}
