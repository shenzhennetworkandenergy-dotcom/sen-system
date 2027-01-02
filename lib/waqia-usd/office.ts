import { randomUUID } from "node:crypto";
type Bind = string | number | null;
type Row = Record<string, Bind>;
type DatabaseSync = {
  prepare(sql: string): {
    get(...values: Bind[]): Row | undefined;
    all(...values: Bind[]): Row[];
    run(...values: Bind[]): { changes: number };
  };
  exec(sql: string): void;
  isTransaction: boolean;
  close(): void;
};
import { usdOfficeFile } from "../customers/shenzhen-db.mjs";
import { hqActor, uuid, type Session } from "../customers/shenzhen-scope.ts";
import { attachUsd } from "./price-book.mjs";
import {
  countryName,
  maxLines,
  shanghaiDate,
  type Customer,
  type Command,
  type Product,
  type Draft,
  type Summary,
} from "./office-model.ts";

type Context = { directory: string; session: Session };
export class OfficeError extends Error {}
function check(ok: unknown, code = "invalid"): asserts ok {
  if (!ok) throw new OfficeError(code);
}
function transact<T>(
  ctx: Context,
  write: boolean,
  work: (db: DatabaseSync, actor: string) => T,
  pricing = false,
) {
  const actor = hqActor(ctx.session);
  check(actor, "denied");
  const sqlite = process.getBuiltinModule("node:sqlite") as {
    DatabaseSync: new (file: string, options: Record<string, boolean>) => DatabaseSync;
  };
  const db = new sqlite.DatabaseSync(usdOfficeFile(ctx.directory), {
    readOnly: !write,
    allowExtension: false,
    enableForeignKeyConstraints: true,
  });
  try {
    db.exec("PRAGMA busy_timeout=1800; PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL");
    check(
      db.prepare("PRAGMA application_id").get()?.application_id === 0x57514f46 &&
        db.prepare("PRAGMA user_version").get()?.user_version === 1,
      "unavailable",
    );
    if (pricing) attachUsd(db, ctx.directory);
    db.exec(write ? "BEGIN IMMEDIATE" : "PRAGMA query_only=ON; BEGIN");
    const result = work(db, actor.id);
    db.exec("COMMIT");
    return result;
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
  }
}
const fields = "id,name,company,email,phone,country,address,source,revision";
const numberFor = (seq: number) => "WQ-USD-" + String(seq).padStart(6, "0");
export function directory(ctx: Context) {
  return transact(ctx, false, (db) => {
    const customers = db
      .prepare("SELECT " + fields + " FROM customers ORDER BY updated DESC")
      .all() as Customer[];
    const history = db
      .prepare(
        "SELECT seq,id,customer,total,json_extract(snapshot,'$.day') AS day,json_extract(snapshot,'$.customer.company') AS company,json_extract(snapshot,'$.customer.name') AS name FROM quotations ORDER BY seq DESC",
      )
      .all();
    const drafts: Summary[] = history.map((r) => ({
      id: String(r.id),
      number: numberFor(Number(r.seq)),
      customerId: String(r.customer),
      total: Number(r.total),
      day: String(r.day),
      title: String(r.company || r.name),
    }));
    return { customers: customers.map((c) => ({ ...c })), drafts };
  });
}
export function getDraft(ctx: Context, id: string): Draft | null {
  check(uuid.test(id));
  return transact(ctx, false, (db) => {
    const row = db.prepare("SELECT seq,id,snapshot,total FROM quotations WHERE id=?").get(id);
    if (!row) return null;
    return {
      ...JSON.parse(String(row.snapshot)),
      number: numberFor(Number(row.seq)),
      id: row.id,
      total: row.total,
    };
  });
}
function clean(value: unknown, size: number) {
  check(
    typeof value === "string" && value.length <= size && !/[\p{Cc}]/u.test(value.replace(/[\r\n]/g, "")),
  );
  return value.trim().replace(/[\t ]+/g, " ");
}
export function saveCustomer(
  ctx: Context,
  input: Extract<Command, { op: "customer" }>,
  verifiedSource?: string,
) {
  return transact(ctx, true, (db, actor) => {
    const c = input.details;
    check(c && typeof c === "object");
    const name = clean(c.name, 100),
      company = clean(c.company, 140),
      country = clean(c.country, 2);
    const address = clean(c.address, 300),
      email = clean(c.email, 150).toLowerCase(),
      phone = clean(c.phone, 35).replace(/[ ()-]/g, "");
    check((name || company) && countryName(country) && (email || phone));
    check(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "email");
    check(!phone || /^\+?\d{6,20}$/.test(phone), "phone");
    check(
      !input.source || (input.source === verifiedSource && uuid.test(input.source) && !input.id),
      "denied",
    );
    const id = input.id ?? randomUUID();
    check(uuid.test(id));
    const data = [name, company, country, email, phone, address, actor, new Date().toISOString()];
    try {
      if (input.id !== undefined) {
        check(Number.isSafeInteger(input.revision));
        const updated = db
          .prepare(
            "UPDATE customers SET name=?,company=?,country=?,email=?,phone=?,address=?,actor=?,updated=?,revision=revision+1 WHERE id=? AND revision=?",
          )
          .run(...data, id, input.revision!);
        check(updated.changes === 1, "stale");
      } else {
        db.prepare(
          "INSERT INTO customers(name,company,country,email,phone,address,actor,updated,id,source,revision) VALUES(?,?,?,?,?,?,?,?,?,?,1)",
        ).run(...data, id, input.source || null);
      }
    } catch (e) {
      if (e instanceof Error && /UNIQUE constraint failed/.test(e.message))
        throw new OfficeError("duplicate");
      throw e;
    }
    return id;
  });
}

export function saveQuote(ctx: Context, input: Extract<Command, { op: "quote" }>, products: Product[]) {
  return transact(
    ctx,
    true,
    (db, actor) => {
      check(
        uuid.test(input.request) &&
          uuid.test(input.customerId) &&
          Array.isArray(input.items) &&
          input.items.length > 0 &&
          input.items.length <= maxLines,
      );
      const existing = db
        .prepare("SELECT id,customer,actor FROM quotations WHERE request=?")
        .get(input.request);
      if (existing) {
        check(existing.actor === actor && existing.customer === input.customerId, "stale");
        return String(existing.id);
      }
      const customer = db
        .prepare("SELECT " + fields + " FROM customers WHERE id=?")
        .get(input.customerId) as Customer | undefined;
      check(customer && customer.revision === input.customerRevision, "stale");
      const day = shanghaiDate(),
        expiry = clean(input.expiry, 10),
        note = clean(input.note, 650);
      check(
        !expiry ||
          (/^\d{4}-\d{2}-\d{2}$/.test(expiry) &&
            expiry >= day &&
            Number.isFinite(Date.parse(expiry)) &&
            new Date(expiry).toISOString().slice(0, 10) === expiry),
        "date",
      );
      const index = new Map(products.map((p) => [p.id, p]));
      const seen = new Set<string>();
      const current = db.prepare("SELECT cents,revision FROM usd.prices WHERE product=?");
      let total = 0;
      const items = input.items.map((line) => {
        check(
          line &&
            uuid.test(line.id) &&
            !seen.has(line.id) &&
            Number.isSafeInteger(line.quantity) &&
            line.quantity >= 1 &&
            line.quantity <= 9999,
        );
        seen.add(line.id);
        const item = index.get(line.id);
        check(item, "price");
        const price = current.get(item.product);
        check(
          price &&
            typeof price.cents === "number" &&
            price.cents > 0 &&
            price.cents === line.cents &&
            price.revision === line.revision &&
            price.cents === item.cents &&
            price.revision === item.revision,
          "price",
        );
        total += price.cents * line.quantity;
        check(Number.isSafeInteger(total), "overflow");
        return { ...item, quantity: line.quantity };
      });
      const id = randomUUID();
      const snapshot = JSON.stringify({ day, expiry, customer, items, note });
      db.prepare(
        "INSERT INTO quotations(id,customer,actor,created,request,currency,total,snapshot) VALUES(?,?,?,?,?,'USD',?,?)",
      ).run(id, customer.id, actor, new Date().toISOString(), input.request, total, snapshot);
      return id;
    },
    true,
  );
}
