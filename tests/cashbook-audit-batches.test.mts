import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createClient } from "@supabase/supabase-js";
import ts from "typescript";
import type { CashbookAuditDay } from "../lib/accounting/audit";

const source = readFileSync(new URL("../lib/accounting/audit.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function auditFixture(size: number, entriesPerDay: (index: number) => number = () => 1, failBatch = 0) {
  // Exercise the real PostgREST URL builder with a local, in-memory transport.
  const days = Array.from({ length: size }, (_, i) => {
    const id = "abcdef00-0000-4000-8000-" + String(i).padStart(12, "0");
    return {
      cashbook_day_id: id, business_date: "2026-12-23", opening_balance: 50, closing_balance: 50,
      cashbook_scope: "PERSONAL", cashbook_owner_id: id, closed_by: id, is_closed: true, audit_status: "PENDING_AUDIT",
    };
  });
  const entries = days.flatMap((d, i) => Array.from({ length: entriesPerDay(i) }, (_, j) => ({
    cashbook_day_id: d.cashbook_day_id, transaction_type: j % 2 ? "expense" : "income", amount: String(i + 1),
  })));
  const dayPages: number[] = [], entryBatches: number[] = [], profileBatches: number[] = [];
  const db = createClient("http://127.0.0.1:1", "test-only", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async input => {
      const url = new URL(String(input));
      const q = url.searchParams;
      const table = url.pathname.split("/").pop();
      const offset = Number(q.get("offset") ?? 0);
      const limit = Number(q.get("limit") ?? 1000);
      let rows: unknown[];
      if (table === "cashbook_days") {
        assert.equal(q.get("is_closed"), "eq.true");
        assert.equal(q.get("order"), "business_date.desc,cashbook_day_id.asc");
        assert.equal(limit, 50);
        rows = days;
        dayPages.push(offset);
      } else {
        const filter = q.get(table === "profiles" ? "id" : "cashbook_day_id")!;
        const ids = filter.slice(4, -1).split(",");
        assert.ok(ids.length <= 50 && url.href.length < 4096);
        if (table === "profiles") {
          profileBatches.push(ids.length);
          rows = ids.map(id => ({ id, full_name: "Person " + id }));
        } else {
          assert.equal(table, "cashbook_entries");
          assert.equal(q.get("order"), "id.asc");
          entryBatches.push(ids.length);
          if (entryBatches.length === failBatch) return Response.json({ message: "fixture failure" }, { status: 400 });
          rows = entries.filter(e => ids.includes(e.cashbook_day_id));
        }
      }
      const slice = rows.slice(offset, offset + limit);
      const range = slice.length ? offset + "-" + (offset + slice.length - 1) : "*";
      return Response.json(slice, { headers: { "content-range": range + "/" + rows.length } });
    } },
  });
  const audit = {} as { getCashbookAuditDays(): Promise<CashbookAuditDay[]> };
  vm.runInNewContext(outputText, {
    exports: audit,
    require: (name: string) => name === "@/lib/supabase/admin" ? { createSupabaseAdminClient: () => db } : {},
  });
  return { load: audit.getCashbookAuditDays, dayPages, entryBatches, profileBatches, entries };
}

test("163 closed days load all 744 entries without mixing different owners on the same date", async () => {
  const fixture = auditFixture(163, i => i < 92 ? 5 : 4);
  const days = await fixture.load();
  assert.equal(days.length, 163);
  assert.equal(fixture.entries.length, 744);
  assert.deepEqual(fixture.dayPages, [0, 50, 100, 150]);
  assert.deepEqual(fixture.entryBatches, [50, 50, 50, 13]);
  assert.deepEqual(fixture.profileBatches, [50, 50, 50, 13]);
  days.forEach((day, i) => {
    assert.equal(day.cashbookOwner.name, "Person " + day.cashbookDayId);
    assert.equal(day.income, (i + 1) * (i < 92 ? 3 : 2));
    assert.equal(day.expense, (i + 1) * 2);
    assert.equal(day.auditStatus, "PENDING_AUDIT");
  });
});

test("empty and exact 50-day batches do not request extra pages", async () => {
  for (const n of [0, 50, 100]) {
    const fixture = auditFixture(n, () => 0);
    const days = await fixture.load();
    assert.equal(days.length, n);
    assert.equal(fixture.dayPages.length, Math.max(1, n / 50));
    assert.equal(fixture.entryBatches.length, n / 50);
    assert.ok(days.every(day => day.income === 0 && day.expense === 0));
  }
});

test("even a single day can span more than 1,000 transactions", async () => {
  const [day] = await auditFixture(1, () => 1201).load();
  assert.equal(day.income, 601);
  assert.equal(day.expense, 600);
});

test("a failed second batch never returns a partial cashbook", async () => {
  await assert.rejects(auditFixture(51, () => 1, 2).load(), /Unable to load cashbook audit days/);
});
