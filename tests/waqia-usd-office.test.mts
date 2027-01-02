import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { newWorkspace } from "../tools/waqia-connected/provision.mjs";
import { migrateUsdOffice } from "../scripts/migrate-waqia-usd-office.mjs";
import { setProductUsd } from "../lib/waqia/connected.mjs";
import { directory, saveQuote, saveCustomer, getDraft } from "../lib/waqia-usd/office.ts";
import { countries, dollars, type Command } from "../lib/waqia-usd/office-model.ts";
import { centralOrigin } from "../lib/customers/shenzhen-scope.ts";

function fixture() {
  const id = randomUUID(),
    dir = newWorkspace();
  const session = {
    user: { id },
    profile: {
      id,
      role: "admin",
      accountRole: "admin",
      status: "active",
      archived_at: null,
      full_name: "Admin",
    },
  };
  const ctx = { directory: dir, session };
  migrateUsdOffice(dir);
  const products = [4200, 9800].map((cents, i) => {
    const product = randomUUID();
    setProductUsd(dir, session, { product, usd: (cents / 100).toFixed(2), usdRevision: "0" });
    return { id: product, product, name: "Adapter " + i, sku: "SKU-" + i, cents, revision: 1 };
  });
  const details = {
    name: "Buyer",
    company: "Sample",
    country: "AE",
    phone: "",
    email: "buyer@example.test",
    address: "",
  };
  const customerId = saveCustomer(ctx, { op: "customer", details });
  const input: Extract<Command, { op: "quote" }> = {
    op: "quote",
    request: randomUUID(),
    customerId,
    customerRevision: 1,
    items: products.map(({ id, revision, cents }) => ({ id, revision, cents, quantity: 1 })),
    expiry: "",
    note: "",
  };
  return { ctx, dir, details, products, input };
}
test("USD office stays separate and saved prices and recipients survive edits", () => {
  const { dir, ctx, details, products, input } = fixture();
  const files = () => ["customers.sqlite", "usd-prices.sqlite"].map((f) => readFileSync(join(dir, f)));
  const before = files();
  const id = saveQuote(ctx, input, products);
  assert.equal(saveQuote(ctx, input, products), id);
  assert.equal(directory(ctx).drafts.length, 1);
  assert.deepEqual(files(), before);
  const draft = getDraft(ctx, id)!;
  assert.equal(draft.number, "WQ-USD-000001");
  assert.equal(dollars(draft.total), "US$140.00");
  assert.deepEqual(
    draft.items.map((i) => i.cents),
    [4200, 9800],
  );
  setProductUsd(dir, ctx.session, { product: products[0].product, usd: "50.00", usdRevision: "1" });
  const next = { ...input, request: randomUUID() };
  assert.throws(() => saveQuote(ctx, next, products), /price/);
  saveCustomer(ctx, {
    op: "customer",
    id: input.customerId,
    revision: 1,
    details: { ...details, company: "New name" },
  });
  assert.throws(() => saveQuote(ctx, next, products), /stale/);
  migrateUsdOffice(dir);
  assert.deepEqual(getDraft(ctx, id), draft);
  assert.equal(directory(ctx).customers[0].company, "New name");
});
test("country required, no district, duplicate and unauthorized SEN imports rejected", () => {
  const { ctx, details } = fixture();
  assert.equal(countries.length, 249);
  assert.throws(
    () => saveCustomer(ctx, { op: "customer", details: { ...details, country: "XX" } }),
    /invalid/,
  );
  assert.throws(
    () =>
      saveCustomer(ctx, { op: "customer", details: { ...details, email: details.email.toUpperCase() } }),
    /duplicate/,
  );
  const source = randomUUID(),
    command = { op: "customer" as const, details: { ...details, email: "other@example.test" }, source };
  assert.throws(() => saveCustomer(ctx, command), /denied/);
  const id = saveCustomer(ctx, command, source);
  assert.equal(directory(ctx).customers.find((c) => c.id === id)?.source, source);
  assert.throws(
    () => saveCustomer(ctx, { ...command, details: { ...details, email: "third@example.test" } }, source),
    /duplicate/,
  );
});
test("never accept a missing, changed or client-supplied price or invalid quantity", () => {
  const { ctx, products, input } = fixture();
  const line = input.items[0];
  for (const items of [
    [],
    [line, line],
    [{ ...line, cents: 1 }],
    [{ ...line, revision: 0 }],
    [{ ...line, id: randomUUID() }],
    [{ ...line, quantity: 0 }],
    [{ ...line, quantity: 1.2 }],
    [{ ...line, quantity: 10000 }],
    Array(101).fill(line),
  ]) {
    assert.throws(() => saveQuote(ctx, { ...input, items }, products));
  }
  assert.throws(() => saveQuote(ctx, input, []), /price/);
  assert.throws(() => saveQuote(ctx, { ...input, expiry: "2020-01-01" }, products), /date/);
  assert.equal(directory(ctx).drafts.length, 0);
});
test("central admins only and exact local host guard", () => {
  const { ctx, products, input } = fixture();
  for (const patch of [
    { role: "customer" },
    { role: "employee" },
    { accountRole: "employee" },
    { status: "inactive" },
    { archived_at: "today" },
  ]) {
    const denied = { ...ctx, session: { ...ctx.session, profile: { ...ctx.session.profile, ...patch } } };
    assert.throws(() => directory(denied), /denied/);
    assert.throws(() => saveQuote(denied, input, products), /denied/);
    assert.throws(() => getDraft(denied, randomUUID()), /denied/);
  }
  const env = {
    NODE_ENV: "development",
    SEN_WAQIA_CONNECTED: "local-only",
    SEN_SHENZHEN_CUSTOMERS: "central-admin",
    SEN_WAQIA_USD_OFFICE: "admin-v1",
    SEN_SHENZHEN_TEST_DIR: ctx.directory,
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:46331",
  };
  assert.equal(centralOrigin("usd.localhost:46330", env), "http://usd.localhost:46330");
  assert.equal(centralOrigin("waqia.sen.com.bd", env), null);
  assert.equal(centralOrigin("usd.localhost:46330", { ...env, NODE_ENV: "production" }), null);
});
