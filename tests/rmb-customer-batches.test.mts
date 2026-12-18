import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

// Load the server-only module in Node, with the real Supabase query builder and no network.
const { registerHooks } = createRequire(import.meta.url)("node:module");
const hooks = registerHooks({
  resolve(specifier: string, context: unknown, next: (name: string, ctx: unknown) => unknown) {
    if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript,export {}" };
    if (specifier === "@/lib/supabase/admin") {
      return { shortCircuit: true, url: new URL("../lib/supabase/admin.ts", import.meta.url).href };
    }
    return next(specifier, context);
  },
});
const env = process.env;
process.env = { ...env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1", SUPABASE_SECRET_KEY: "test-only" };
const { getRmbCustomerOptions } = await import("../lib/rmb-payments/data.ts").finally(() => {
  process.env = env;
  hooks.deregister();
});

function fixture(count: number, failAt?: number) {
  const customers = Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  }));
  const batches: string[][] = [];
  const fetch = async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname === "/rest/v1/profiles") {
      assert.equal(url.searchParams.get("role"), "eq.customer");
      assert.equal(url.searchParams.get("status"), "eq.active");
      assert.equal(url.searchParams.get("limit"), "500");
      return Response.json(customers);
    }
    assert.equal(url.pathname, "/rest/v1/rmb_customer_preferences");
    const ids = url.searchParams.get("customer_id")!.slice(4, -1).split(",");
    batches.push(ids);
    if (ids.length > 50 || (failAt && batches.length >= failAt)) {
      return new Response("Bad Gateway", { status: 502 });
    }
    return Response.json(ids.filter((id) => !id.endsWith("3")).reverse().map((id) => ({
      customer_id: id, service_percentage: id.endsWith("7") ? "4.50" : "2.00",
    })));
  };
  return { customers, batches, fetch };
}

for (const [count, sizes] of [
  [0, []], [1, [1]], [50, [50]], [51, [50, 1]], [147, [50, 50, 47]], [500, Array(10).fill(50)],
] as const) {
  test(`Create RMB Job preserves customer order and rates for ${count} active customers`, async (t) => {
    const { customers, batches, fetch } = fixture(count);
    t.mock.method(globalThis, "fetch", fetch);
    const options = await getRmbCustomerOptions();
    assert.deepEqual(batches.map((batch) => batch.length), sizes);
    assert.deepEqual(batches.flat(), customers.map(({ id }) => id));
    assert.deepEqual(options, customers.map(({ id }) => ({
      id, service_percentage: id.endsWith("3") ? null : id.endsWith("7") ? 4.5 : 2,
    })));
  });
}

test("Create RMB Job never treats an unavailable batch as missing service charges", async (t) => {
  const { fetch } = fixture(147, 2);
  t.mock.method(globalThis, "fetch", fetch);
  await assert.rejects(getRmbCustomerOptions(), /Unable to load RMB customer preferences/);
});
