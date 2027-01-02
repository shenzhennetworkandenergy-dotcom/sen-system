import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { usdContext, pricedProducts } from "@/lib/waqia-usd/office-access";
import { directory, getDraft } from "@/lib/waqia-usd/office";
import { issuer, shanghaiDate } from "@/lib/waqia-usd/office-model";
import { uuid } from "@/lib/customers/shenzhen-scope";
import { Builder, SavedQuote } from "../Desk";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "same-origin" as const };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string; id?: string }>;
}) {
  const ctx = await usdContext();
  const { customer, id } = await searchParams;
  const subtitle = issuer + (ctx.local ? " · Local preview" : "");
  if (id) {
    if (typeof id !== "string" || !uuid.test(id)) notFound();
    const draft = getDraft(ctx, id);
    if (!draft) notFound();
    return (
      <DashboardShell admin title={"USD Quotation · " + draft.number} subtitle={subtitle}>
        <SavedQuote draft={draft} />
      </DashboardShell>
    );
  }
  const { customers, drafts } = directory(ctx);
  if (customer && !customers.some((c) => c.id === customer)) notFound();
  return (
    <DashboardShell admin title="Create USD Quotation" subtitle={subtitle}>
      <Builder
        customers={customers}
        drafts={drafts}
        products={await pricedProducts(ctx.directory)}
        initial={customer}
        today={shanghaiDate()}
      />
    </DashboardShell>
  );
}
