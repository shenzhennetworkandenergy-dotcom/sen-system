import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const required = [
  "supabase/migrations/202607230001_minimal_sales_module.sql",
  "supabase/migrations/202608230001_sales_payment_accounting_integration.sql",
  "supabase/tests/minimal_sales.sql",
  "supabase/tests/sales_payment_accounting.sql",
  "app/admin/sales/page.tsx",
  "app/admin/sales/new/page.tsx",
  "app/admin/sales/[saleId]/page.tsx",
  "app/admin/sales/[saleId]/documents/[documentId]/page.tsx",
  "app/admin/sales/actions.ts",
  "components/sales/SaleBuilder.tsx",
  "components/sales/SalePaymentMethodFields.tsx",
  "lib/sales/payment-accounting.ts",
  "lib/sales/data.ts",
  "app/account/sales/page.tsx",
  "app/admin/users/[id]/sales/page.tsx",
  "docs/SALES.md",
];
for (const file of required) if (!fs.existsSync(path.join(root, file))) throw new Error(`Missing Sales file: ${file}`);

const migration = read(required[0]);
for (const token of ["create_minimal_sale", "record_sale_payment", "generate_sale_document", "sale_price_adjustments", "sale_payments", "sale_documents"]) {
  if (!migration.includes(token)) throw new Error(`Sales migration is missing ${token}`);
}
const actions = read("app/admin/sales/actions.ts");
for (const token of ["sales.create", "sales.reserve_stock", "sales.cancel", "sales.record_payment", "sales.create_invoice", "create_minimal_sale"]) {
  if (!actions.includes(token)) throw new Error(`Sales actions are missing ${token}`);
}
const navigation = read("lib/navigation/dashboard.ts");
if (!/label:\s*"Sales"/.test(navigation) || !navigation.includes("routes.adminSales")) throw new Error("Sales navigation is not operational");
const invoice = read("components/sales/SaleDocument.tsx");
for (const token of ["Amount paid", "Remaining balance", "Payment method", "Date and time", "sale_payments", "downloadName"]) {
  if (!invoice.includes(token)) throw new Error(`Sales invoice is missing ${token}`);
}
const paymentMigration = read("supabase/migrations/202608230001_sales_payment_accounting_integration.sql");
for (const token of ["requested_operation_id", "requested_receipt_channel", "sale_payment_id", "4000", "cashbook_days", "cashbook_entries"]) {
  if (!paymentMigration.includes(token)) throw new Error(`Sales payment accounting migration is missing ${token}`);
}
const paymentForm = read("components/sales/SalePaymentMethodFields.tsx");
for (const token of ["receipt_channel", "advance_payment", "other"]) {
  if (!paymentForm.includes(token)) throw new Error(`Sales payment form is missing ${token}`);
}
const saleDetail = read("app/admin/sales/[saleId]/page.tsx");
const paymentSubmission = read("components/sales/SalePaymentForm.tsx");
if (!saleDetail.includes("<SalePaymentForm") || !paymentSubmission.includes('name="operation_id"')) throw new Error("Sales payment form is missing its operation ID");
if (!paymentSubmission.includes("disabled={pending}")) throw new Error("Sales payment form permits submit while recording");
for (const token of ["buildSalePaymentRpcArguments", "operation_id", "receipt_channel", "/admin/accounting"]) {
  if (!actions.includes(token)) throw new Error(`Sales payment action is missing ${token}`);
}
const printButton = read("components/sales/PrintDocumentButton.tsx");
for (const token of ["fileName", "document.title", "window.print()"]) {
  if (!printButton.includes(token)) throw new Error(`Invoice download naming is missing ${token}`);
}
const packageJson = JSON.parse(read("package.json"));
if (!packageJson.scripts["test:sales"]) throw new Error("Sales verification script is not registered");
console.log("Minimal Sales static verification passed.");
