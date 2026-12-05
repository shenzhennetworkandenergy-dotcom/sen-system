import MoneyReceiptDocument from "@/components/sales/MoneyReceiptDocument";

export const dynamic = "force-dynamic";

export default async function PaymentReceiptPage({ params }: { params: Promise<{ saleId: string; paymentId: string }> }) {
  const { saleId, paymentId } = await params;
  return <MoneyReceiptDocument saleId={saleId} paymentId={paymentId} />;
}
