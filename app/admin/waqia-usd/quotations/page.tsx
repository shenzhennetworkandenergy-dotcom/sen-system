import { enabled as rmbEnabled } from "@/lib/shenzhen/server";
import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { usdContext, pricedProducts } from "@/lib/waqia-usd/office-access";
import { staff } from "@/lib/waqia-usd/company";
import { directory, getDraft, currentSeller, quotationId } from "@/lib/waqia-usd/office";
import { issuer, shanghaiDate } from "@/lib/waqia-usd/office-model";
import { uuid } from "@/lib/customers/shenzhen-scope";
import { Builder, SavedQuote } from "../Desk";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "same-origin" as const };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string; id?: string; number?: string }>;
}) {
  const ctx = await usdContext();
  const { customer, id: key, number } = await searchParams;
  if (number !== undefined && (key || typeof number !== "string")) notFound();
  const id = number !== undefined ? quotationId(ctx, number) : key;
  if (number !== undefined && !id) notFound();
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
      {rmbEnabled() && (
        <a
          className="mb-3 inline-block font-semibold text-blue-800"
          href="/admin/branch-customers/commerce?new=quote"
        >
          Switch to RMB quotation ↗
        </a>
      )}
      <Builder
        seller={currentSeller(ctx, await staff())}
        customers={customers.sort(
          (a, b) =>
            (a.company || a.name).localeCompare(b.company || b.name, "en", { sensitivity: "base" }) ||
            a.name.localeCompare(b.name, "en"),
        )}
        drafts={drafts}
        products={await pricedProducts(ctx.directory)}
        initial={customer}
        today={shanghaiDate()}
      />
    </DashboardShell>
  );
}
