import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newWorkspace } from "../tools/waqia-connected/provision.mjs";
import { migrateCommerce } from "../scripts/migrate-shenzhen-commerce.mjs";
import { provision } from "../lib/customers/shenzhen-db.mjs";
import { save } from "../lib/customers/shenzhen-register.ts";
import { setPrice, offers, adminPrices } from "../lib/waqia/connected.mjs";
import { catalogue, execute, documentDetail, register } from "../lib/shenzhen/commerce.ts";
import { keyOf, type Command, type Operation } from "../lib/shenzhen/model.ts";

const id = randomUUID();
const session = {
  user: { id },
  profile: { id, role: "admin", accountRole: "admin", status: "active", archived_at: null, full_name: "HQ" },
};
const company = { name: "Office", address: "Sample", bank: "CNY test" };
function setup(count = 2) {
  // Separate physical files exercise the real multi-database commit and rollback path.
  const directory = mkdtempSync(join(realpathSync(tmpdir()), "sen-sz-office-"));
  provision(directory);
  const inventory = newWorkspace();
  const ctx = { directory, inventory, session };
  const customer =
    "main:" +
    save(directory, session, {
      op: "create",
      name: "Customer",
      company: "Test",
      email: "customer@example.test",
      phone: "",
    });
  const products = Array.from({ length: count }, (_, i) => ({
    product: randomUUID(),
    variant: i === 1 ? randomUUID() : "",
    sku: "TEST-" + i,
    name: "Item " + i,
    model: "Test",
  }));
  const price = (i: number, unit: string, available = "10", revision = "0") =>
    setPrice(inventory, session, {
      ...products[i],
      unit,
      available,
      revision,
      expires: "",
      published: "1",
      copy: { zhName: "样品" },
    });
  products.forEach((_, i) => price(i, "100.25"));
  migrateCommerce(directory, inventory);
  migrateCommerce(directory, inventory);
  const run = (command: Command) => execute(ctx, command, products);
  const doc = (id: string) => documentDetail(ctx, id).doc;
  const act = (id: string, op: Operation) =>
    run({ op, id, request: randomUUID(), revision: doc(id).revision });
  const read = () => catalogue(ctx, products).products;
  run({ op: "settings", request: randomUUID(), revision: 0, issuer: company });
  const input: Command = {
    op: "save",
    kind: "quote",
    request: randomUUID(),
    revision: 0,
    customer,
    lines: products.map((p) => ({ key: keyOf(p), unit: 10025, quantity: 4 })),
    discount: 125,
    payment: "50%",
    delivery: "4 weeks",
    expires: "2099-01-01",
  };
  return { ctx, run, doc, act, read, input, products, price };
}

test("100-line draft is editable, integer CNY, immutable after issue, exactly one sale and delivery", () => {
  const { run, doc, act, read, input, ctx } = setup(100);
  const id = run(input);
  assert.equal(run(input), id);
  assert.equal(doc(id).data.lines.length, 100);
  assert.equal(doc(id).total, 100 * 4 * 10025 - 125);
  const edit = { ...input, id, request: randomUUID(), revision: 1, discount: 0 };
  run(edit);
  assert.throws(() => run({ ...edit, request: randomUUID() }), /stale/);
  assert.equal(doc(id).total, 4010000);
  act(id, "issue");
  assert.throws(() => act(id, "convert"), /stale/);
  assert.throws(() => run({ ...edit, request: randomUUID(), revision: 3 }), /stale/);
  act(id, "accept");
  assert.ok(read().every((p) => p.reserved === 0 && p.onHand === 10));
  const convert = { op: "convert" as const, id, request: randomUUID(), revision: 4 };
  const sale = run(convert);
  assert.equal(run(convert), sale);
  assert.throws(() => act(id, "convert"), /stale/);
  assert.equal(register(ctx).rows.length, 2);
  assert.equal(register(ctx, 1, doc(sale).invoice!).rows.length, 1);
  assert.ok(read().every((p) => p.reserved === 4 && p.onHand === 10));
  act(sale, "deliver");
  assert.throws(() => act(sale, "deliver"), /stale/);
  assert.throws(() => act(sale, "cancel"), /stale/);
  assert.ok(read().every((p) => p.reserved === 0 && p.onHand === 6));
});

test("direct sale holds exact variants, web sees only free stock, cancel returns it, stale price forms cannot overwrite", () => {
  const { run, doc, act, read, input, ctx, products, price } = setup();
  const id = run({ ...input, kind: "sale" });
  act(id, "confirm");
  assert.match(doc(id).invoice!, /^SZ-INV-/);
  assert.equal(offers(ctx.inventory, products)[1].available, 6);
  assert.equal(offers(ctx.inventory, products, true)[0].available, 6);
  assert.throws(() => price(0, "100.25", "10", "1"), /stale/);
  assert.throws(() => price(0, "100.25", "2", "2"), /stock/);
  act(id, "cancel");
  assert.throws(() => act(id, "cancel"), /stale/);
  assert.equal(offers(ctx.inventory, products)[1].available, 10);
  assert.equal(adminPrices(ctx.inventory, session).get(keyOf(products[1])).copy.zhName, "样品");
  assert.ok(read().every((p) => p.reserved === 0 && p.onHand === 10));
});

test("insufficient stock on last line rolls back every hold and conversion in both files", () => {
  const { run, doc, act, read, input, ctx } = setup();
  input.lines![1].quantity = 11;
  const id = run(input);
  act(id, "issue");
  act(id, "accept");
  assert.throws(() => act(id, "convert"), /stock/);
  assert.equal(doc(id).status, "accepted");
  assert.equal(register(ctx).rows.length, 1);
  assert.ok(read().every((p) => p.reserved === 0 && p.onHand === 10));
});

test("inactive staff, missing CNY prices, forged amounts, duplicate SKUs and invalid totals are blocked", () => {
  const { run, doc, act, ctx, input, price } = setup();
  assert.throws(
    () => register({ ...ctx, session: { ...session, profile: { ...session.profile, role: "employee" } } }),
    /denied/,
  );
  assert.throws(() => run({ ...input, discount: 1234567 }), /invalid/);
  assert.throws(() => run({ ...input, lines: [input.lines![0], input.lines![0]] }), /invalid/);
  assert.throws(() => run({ ...input, expires: "2020-01-01" }), /date/);
  assert.throws(() => run({ ...input, lines: [{ ...input.lines![0], unit: 1 }] }), /stale/);
  price(0, "", "10", "1");
  input.lines![0].unit = null;
  const id = run(input);
  assert.equal(doc(id).total, null);
  assert.throws(() => act(id, "issue"), /price/);
  assert.throws(
    () => run({ ...input, request: randomUUID(), lines: Array(101).fill(input.lines![0]) }),
    /invalid/,
  );
});

test("another sale cannot oversell and a price change does not rewrite saved documents", () => {
  const { run, doc, act, input, price } = setup();
  input.lines![0].quantity = 7;
  const a = run({ ...input, kind: "sale" });
  const b = run({ ...input, kind: "sale", request: randomUUID() });
  act(a, "confirm");
  assert.throws(() => act(b, "confirm"), /stock/);
  act(a, "deliver");
  price(0, "105.00", "10", "3");
  assert.throws(() => act(b, "confirm"), /price/);
  run({ op: "settings", request: randomUUID(), revision: 1, issuer: { ...company, bank: "New account" } });
  assert.equal(doc(a).data.issuer.bank, company.bank);
  assert.equal(doc(a).data.lines[0].unit, 10025);
});
