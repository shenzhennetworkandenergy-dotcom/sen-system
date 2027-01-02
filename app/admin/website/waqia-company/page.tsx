import { DashboardShell } from "@/components/dashboard/Shell";
import { companyEditor, staff } from "@/lib/waqia-usd/company";
import { settings } from "@/lib/waqia-usd/office";
import { issuer } from "@/lib/waqia-usd/office-model";
import Editor from "./Editor";

export const dynamic = "force-dynamic";
export default async function Page() {
  const ctx = await companyEditor();
  const employees = await staff();
  return (
    <DashboardShell admin title="Waqia · Company & signature" subtitle={issuer}>
      <Editor employees={employees} {...settings(ctx, employees)} />
    </DashboardShell>
  );
}
