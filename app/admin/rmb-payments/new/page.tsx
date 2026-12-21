import { connection } from "next/server";

import { DashboardShell } from "@/components/dashboard/Shell";
import { RmbPaymentForm } from "@/app/admin/rmb-payments/new/RmbPaymentForm";
import { requireProfile } from "@/lib/auth/session";
import { getRmbActiveRates, getRmbCustomerOptions, getRmbSetupOptions } from "@/lib/rmb-payments/data";

export const dynamic = "force-dynamic";

export default async function NewRmbPaymentPage() {
  await connection();
  await requireProfile(["admin"]);
  const [customers, setup, rates] = await Promise.all([
    getRmbCustomerOptions(),
    getRmbSetupOptions(),
    getRmbActiveRates(),
  ]);

  return <DashboardShell admin title="Create RMB Payment Job" subtitle="Record an isolated foreign-currency China payment-service job.">
    <RmbPaymentForm customers={customers} currencies={setup.currencies} methods={setup.methods}
      activeRates={Object.fromEntries(rates.map((rate) => [rate.currency_code, String(rate.rate_bdt)]))} />
  </DashboardShell>;
}
