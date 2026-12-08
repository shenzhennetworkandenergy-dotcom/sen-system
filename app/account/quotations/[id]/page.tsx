import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DashboardShell } from "@/components/dashboard/Shell";
import { requireProfile } from "@/lib/auth/session";
import { money } from "@/lib/orders/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function CustomerQuotationDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { profile } = await requireProfile(["customer", "admin"]);
  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: quote, error } = await createSupabaseAdminClient().from("quotation_requests")
    .select("reference,subject,total_amount,currency,quotation_request_items(id,product_name_snapshot,sku_snapshot,quantity,unit_price,line_total)")
    .eq("id", id).eq("profile_id", profile.id).like("reference", "CQ-%").maybeSingle();
  if (error) throw new Error("Unable to load this quotation.");
  if (!quote) notFound();

  return (
    <DashboardShell title={quote.subject} subtitle={quote.reference}>
      <Link href="/account/quotations" className="mb-4 inline-block text-sm font-semibold text-[var(--primary)]">← My quotations</Link>
      <div className="overflow-x-auto rounded-2xl border bg-[var(--surface)]">
        <table className="w-full min-w-[32rem] text-sm">
          <thead className="bg-slate-100 text-left">
            <tr>{["Product", "Quantity", "Unit price", "Line total"].map((heading) => <th key={heading} scope="col" className="p-4">{heading}</th>)}</tr>
          </thead>
          <tbody>
            {quote.quotation_request_items.map((item) => (
              <tr key={item.id} className="border-t">
                <th scope="row" className="p-4 text-left"><strong className="block">{item.product_name_snapshot}</strong><span className="font-normal text-slate-600">{item.sku_snapshot}</span></th>
                <td className="p-4">{Number(item.quantity).toLocaleString("en-BD")}</td>
                <td className="p-4">{money(item.unit_price, quote.currency)}</td>
                <td className="p-4 font-semibold">{money(item.line_total, quote.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t bg-slate-50">
            <tr><th scope="row" colSpan={3} className="p-4 text-right">Quotation total</th><td className="p-4 font-bold">{money(quote.total_amount, quote.currency)}</td></tr>
          </tfoot>
        </table>
      </div>
    </DashboardShell>
  );
}
