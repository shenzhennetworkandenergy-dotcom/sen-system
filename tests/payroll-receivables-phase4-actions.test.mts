import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const actionsPath = join(root, "app", "admin", "hr", "payroll", "payroll-actions.ts");

test("Payroll Paid delegates to the trusted atomic boundary", async () => {
  const source = await readFile(actionsPath, "utf8");
  assert.match(source, /mark_hr_payroll_paid_with_receivables/);
  assert.doesNotMatch(source, /status === "paid"[\s\S]{0,500}\.from\("hr_payroll_records"\)\.update/);
  assert.doesNotMatch(source, /status === "paid"[\s\S]{0,500}journal_entries|cashbook_entries/);
});

test("Payroll action keeps Admin/Payroll authorization and exposes Phase 4 plan operations", async () => {
  const [source, rulesMigration] = await Promise.all([
    readFile(actionsPath, "utf8"),
    readFile("supabase/migrations/202612060005_hr_attendance_deduction_rules.sql", "utf8"),
  ]);
  assert.match(source, /requireHrAdmin\(\)/);
  assert.match(source, /rpc\("save_hr_payroll_draft_with_attendance"/);
  assert.match(rulesMigration, /rename to store_hr_payroll_draft_v1/);
  assert.match(rulesMigration, /saved_id:=public\.store_hr_payroll_draft_v1\(/);
  assert.match(source, /cancel_hr_payroll_v1/);
  assert.match(source, /confirm_hr_payroll_approval_v1/);
  assert.match(source, /assertPayrollStatusTransition/);
});
