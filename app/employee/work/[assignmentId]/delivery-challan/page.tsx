import { notFound } from "next/navigation";
import SaleDocument from "@/components/sales/SaleDocument";
import { requireProfile } from "@/lib/auth/session";
import { getAssignedEpsChallan } from "@/lib/orders/eps-paid-fulfilment";

export const dynamic = "force-dynamic";

export default async function EmployeeDeliveryChallanPage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const { profile } = await requireProfile(["employee"]);
  if (profile.archived_at) notFound();
  const { assignmentId } = await params;
  const challan = await getAssignedEpsChallan(assignmentId, profile.id);
  if (!challan) notFound();
  return <SaleDocument saleId={challan.orderId} documentId={challan.challanId}
    sharedCustomerId={challan.customerId} sharedDocumentType="delivery_challan" />;
}
