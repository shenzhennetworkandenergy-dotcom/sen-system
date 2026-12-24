import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import * as crypto from "node:crypto";
import ts from "typescript";

const actor = "a4522252-4072-4b9e-b7bb-488c8936ad33";
const secret = "s".repeat(32);
const firstDate = "2026-12-05";
const source = await readFile("app/api/hr/monthly-payroll/route.ts", "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function setup(failure?: string) {
  const calls: Array<{ name: string; args: Record<string, string> }> = [];
  const client = {
    async rpc(name: string, args: Record<string, string>) {
      calls.push({ name, args: { ...args } });
      if (name === failure) return { error: { code: "TEST" } };
      return { data: name === "generate_hr_monthly_payroll_v1" ? { status: "not_due" } : { supports: 2, vouchers: 1 } };
    },
  };
  const env = { HR_PAYROLL_JOB_SECRET: secret, HR_PAYROLL_JOB_ADMIN_ID: actor, HR_PAYROLL_JOB_FIRST_DATE: firstDate };
  const route = {} as { POST(request: Request): Promise<Response> };
  vm.runInNewContext(compiled.outputText, {
    exports: route, Buffer, Response, process: { env }, console: { error() {} },
    require(name: string) {
      if (name === "node:crypto") return crypto;
      assert.equal(name, "@/lib/supabase/admin");
      return { createSupabaseAdminClient: () => client };
    },
  });
  const post = (key = secret) => route.POST(new Request("http://localhost/api/hr/monthly-payroll", {
    method: "POST", headers: { authorization: "Bearer " + key },
  }));
  return { post, calls, env };
}

test("a missing scheduler credential or invalid actor must never run either task", async () => {
  const { post, calls, env } = setup();
  assert.equal((await post("")).status, 401);
  assert.equal((await post("x".repeat(32))).status, 401);
  env.HR_PAYROLL_JOB_ADMIN_ID = "";
  assert.equal((await post()).status, 503);
  assert.equal(calls.length, 0);
});

test("first-of-month expenses run even when payroll isn't due", async () => {
  const { post, calls } = setup();
  const result = await post();
  assert.deepEqual(await result.json(), { status: "not_due", expenses: { supports: 2, vouchers: 1 } });
  assert.deepEqual(calls, [
    { name: "generate_hr_monthly_payroll_v1", args: { actor_profile_id: actor, first_payroll_date: firstDate } },
    { name: "prepare_monthly_expenses_v1", args: { actor_profile_id: actor } },
  ]);
});

test("a failure in either task signals the scheduler to retry without skipping the other", async () => {
  for (const failed of ["generate_hr_monthly_payroll_v1", "prepare_monthly_expenses_v1"]) {
    const { post, calls } = setup(failed);
    assert.equal((await post()).status, 503);
    assert.equal(calls.length, 2);
  }
});
