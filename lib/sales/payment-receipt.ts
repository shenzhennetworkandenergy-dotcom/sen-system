export function moneyReceiptNumber(paymentDate: string, paymentId: string) {
  const date = paymentDate.replaceAll("-", "");
  const reference = paymentId.replaceAll("-", "").slice(0, 8).toUpperCase();
  return `MR-${date}-${reference}`;
}

export function isVerifiedEpsPayment(relation: { status: string } | { status: string }[] | null) {
  const attempt = Array.isArray(relation) ? relation[0] : relation;
  return attempt?.status === "paid";
}
