import Link from "next/link";
import { connection } from "next/server";
import { DashboardShell } from "@/components/dashboard/Shell";
import { CustomerQuotationBuilder } from "@/components/quotations/CustomerQuotationBuilder";
import { requireProfile } from "@/lib/auth/session";
import { saveCustomerQuotation } from "./actions";

export default async function CreateCustomerQuotationPage() {
  await connection();
  await requireProfile(["customer", "admin"]);
  return (
    <DashboardShell title="Create quotation" subtitle="Select catalogue products, enter quantities and save your quotation.">
      <div className="mb-4 flex flex-wrap gap-4 text-sm font-semibold text-[var(--primary)]">
        <Link href="/account/quotations">My quotations</Link>
        <Link href="/request-quote/general">Request custom pricing</Link>
      </div>
      <CustomerQuotationBuilder save={saveCustomerQuotation.bind(null, crypto.randomUUID())} />
    </DashboardShell>
  );
}
