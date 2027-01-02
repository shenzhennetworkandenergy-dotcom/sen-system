import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { selectedCustomer } from "@/lib/customers/shenzhen-server";
import { usdContext } from "@/lib/waqia-usd/office-access";
import { directory } from "@/lib/waqia-usd/office";
import { issuer } from "@/lib/waqia-usd/office-model";
import { Customers } from "../Desk";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "same-origin" as const };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sen?: string; saved?: string }>;
}) {
  const ctx = await usdContext();
  const { sen, saved } = await searchParams;
  const source = typeof sen === "string" && sen ? await selectedCustomer(sen) : null;
  if (sen && !source) notFound();
  const { customers, drafts } = directory(ctx);
  return (
    <DashboardShell admin title="USD Customers" subtitle={issuer + (ctx.local ? " · Local preview" : "")}>
      <Customers customers={customers} drafts={drafts} source={source} saved={saved} />
    </DashboardShell>
  );
}
