import { notFound } from "next/navigation";
import { connection } from "next/server";

import { PayrollVoucher } from "@/components/hr/PayrollVoucher";
import { requireHrAdmin } from "@/lib/hr/admin";
import { getHrPayrollVoucher } from "@/lib/hr/operational";

export const dynamic = "force-dynamic";

export default async function PayrollVoucherPage({ params }: { params: Promise<{ payrollId: string }> }) {
  await connection();
  await requireHrAdmin();
  const { payrollId } = await params;
  const voucher = await getHrPayrollVoucher(payrollId);
  if (!voucher) notFound();
  return <PayrollVoucher voucher={voucher} />;
}
