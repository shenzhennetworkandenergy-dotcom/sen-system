import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load<T>(path: string, imports: Record<string, unknown>) {
  const exports = {};
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(compiled.outputText, {
    exports, console,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Unexpected import " + name);
      return imports[name];
    },
  });
  return exports as T;
}

function fixture(role = "admin") {
  const writes: { key: string; value: Record<string, string>; updated_by: string }[] = [];
  const audit: unknown[] = [];
  const refreshed: string[] = [];
  const db = {
    from(table: string) {
      assert.ok(["system_settings", "attara_receipts"].includes(table));
      return {
        select() { return this; },
        eq(field: string, value: string) {
          if (table === "attara_receipts") {
            assert.equal(field, "order_id");
            return { maybeSingle: () => ({
              data: value === "other" ? { order_id: value } : null,
              error: value === "unknown" ? { code: "unknown" } : null,
            }) };
          }
          assert.equal(field, "key");
          assert.equal(value, "sales_document_bank_details");
          return { maybeSingle: () => ({ data: writes.at(-1), error: null }) };
        },
        upsert(row: typeof writes[number]) {
          assert.equal(table, "system_settings");
          writes.push(row);
          return { error: null };
        },
      };
    },
  };
  const imports = { "server-only": {}, "@/lib/supabase/admin": { createSupabaseAdminClient: () => db } };
  const bank = load<typeof import("../lib/documents/bank-details.ts")>("lib/documents/bank-details.ts", imports);
  const actions = load<typeof import("../app/admin/settings/payments/actions.ts")>("app/admin/settings/payments/actions.ts", {
    ...imports,
    "@/lib/documents/bank-details": bank,
    "next/navigation": { redirect(path: string) { throw new Error(path); } },
    "next/cache": { revalidatePath(path: string) { refreshed.push(path); } },
    "@/lib/auth/session": { requireProfile(roles: string[]) {
      if (!roles.includes(role)) throw new Error("not authorized");
      return { profile: { role, id: "demo-admin" } };
    } },
    "@/lib/audit/log": { writeAuditLog(event: unknown) { audit.push(event); } },
  });
  return { bank, save: actions.saveDocumentBankDetailsAction, writes, audit, refreshed };
}

function account(number: string) {
  const form = new FormData();
  form.set("account_number", number);
  form.set("account_name", "Local Test");
  form.set("bank_name", "Demo Bank");
  form.set("branch_name", "Demo Branch");
  form.set("swift_code", "testbd00");
  return form;
}

test("one admin default replaces the prior account on subsequent sales and document reads", async () => {
  const { bank, save, writes, audit, refreshed } = fixture();
  assert.equal((await bank.readDocumentBankDetails()).details, null);
  for (const number of ["000123", "000456"]) {
    await assert.rejects(save(account(number)), /settings\/payments\?success=/);
    assert.equal(writes.at(-1)?.key, "sales_document_bank_details");
    assert.equal(writes.at(-1)?.updated_by, "demo-admin");
    const document = await bank.readDocumentBankDetails();
    assert.equal(document.details?.account_number, number);
    assert.equal(document.details?.swift_code, "TESTBD00");
    assert.equal(document.details?.routing_number, "");
    assert.equal((await bank.readSaleBankDetails("sen"))?.details?.account_number, number);
    assert.equal(await bank.readSaleBankDetails("other"), null);
    assert.equal(await bank.readSaleBankDetails("unknown"), null);
    assert.equal(refreshed.at(-1), "/admin/settings/payments");
  }
  assert.equal(audit.length, 2);
  assert.doesNotMatch(JSON.stringify(audit), /000123|000456/);
});

test("unauthorized and incomplete changes do not replace a saved account", async () => {
  for (const role of ["employee", "customer"]) {
    const { save, writes } = fixture(role);
    await assert.rejects(save(account("123")), /not authorized/);
    assert.equal(writes.length, 0);
  }
  const { save, writes, bank } = fixture();
  await assert.rejects(save(account("00100")), /success=/);
  for (const value of ["", " ", "1\n2", "1".repeat(41)]) {
    await assert.rejects(save(account(value)), /error=/);
  }
  assert.equal(writes.length, 1);
  assert.equal((await bank.readDocumentBankDetails()).details?.account_number, "00100");
});

test("SEN admin and printed documents share a single account setting", () => {
  const source = (path: string) => readFileSync(path, "utf8");
  const settings = source("app/admin/settings/payments/page.tsx");
  assert.match(settings, /requireProfile\(\["admin"\]\)/);
  assert.match(settings, /action=\{saveDocumentBankDetailsAction\}/);
  assert.match(source("lib/navigation/dashboard.ts"), /key:"bank-details".+employeeVisible:false/);
  for (const file of ["components/quotations/QuotationDocument.tsx", "components/sales/SaleDocument.tsx",
    "lib/cargo-tracking/InvoiceTemplate.tsx"]) {
    assert.match(source(file), /readDocumentBankDetails\(\)/);
    assert.match(source(file), /<DocumentBankDetails details=\{bank.details\}/);
  }
  assert.match(source("app/admin/sales/[saleId]/page.tsx"), /readSaleBankDetails\(saleId\)/);
  assert.match(source("components/sales/SaleDocument.tsx"), /isInvoice \? readDocumentBankDetails\(\) : null/);
});
