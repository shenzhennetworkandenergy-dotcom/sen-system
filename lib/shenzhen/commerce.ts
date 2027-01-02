type Bind = string | number | null;
type SqlRow = Record<string, Bind>;
type DatabaseSync = {
  prepare: (sql: string) => {
    get(...values: Bind[]): SqlRow | undefined;
    all(...values: Bind[]): SqlRow[];
    run(...values: Bind[]): { changes: number };
  };
};
import { randomUUID, createHash } from "node:crypto";
import { transaction } from "../customers/shenzhen-db.mjs";
import { hqActor, site, uuid, type Session } from "../customers/shenzhen-scope.ts";
import {
  todaySZ,
  keyOf,
  type Entry,
  type Contact,
  type Copy,
  type Issuer,
  type Snapshot,
  type Command,
  type Product,
  type Doc,
} from "./model.ts";

export type Office = { directory: string; inventory: string; session: Session };
type Row = Omit<Doc, "data"> & { snapshot: string; customer: string };
export class CommerceError extends Error {}
function check(value: unknown, reason = "invalid"): asserts value {
  if (!value) throw new CommerceError(reason);
}
function clean(input: unknown, limit: number) {
  check(
    typeof input === "string" && input.length <= limit && !/[\p{Cc}]/u.test(input.replace(/[\n\r\t]/g, "")),
  );
  return input.trim();
}
function read<T>(
  ctx: Office,
  write: boolean,
  body: (db: DatabaseSync, stock: string, actor: string) => T,
): T {
  const actor = hqActor(ctx.session);
  check(actor, "denied");
  return transaction(
    ctx.directory,
    write,
    (db: DatabaseSync, stock: string) => body(db, stock, actor.id),
    ctx.inventory,
  );
}
function contactRows(db: DatabaseSync, stock: string, key?: string) {
  const offices = stock === "main" ? ["main"] : ["main", stock];
  return offices.flatMap(
    (schema) =>
      db
        .prepare(
          `SELECT ? || id AS key,name,company,email,phone FROM ${schema}.contacts
    WHERE site=? AND archived=0 ${key ? "AND id=?" : ""} ORDER BY name`,
        )
        .all(schema + ":", site, ...(key ? [key.split(":")[1] || ""] : [])) as Contact[],
  );
}
function getIssuer(db: DatabaseSync) {
  const row = db.prepare("SELECT version,info FROM sz_issuer WHERE id=1").get();
  return {
    version: Number(row?.version ?? 0),
    info: (row ? JSON.parse(String(row.info)) : { name: "", address: "", bank: "" }) as Issuer,
  };
}
function getDoc(db: DatabaseSync, id: string) {
  check(typeof id === "string" && uuid.test(id));
  const row = db.prepare("SELECT * FROM sz_documents WHERE id=?").get(id) as Row | undefined;
  check(row, "missing");
  const { snapshot, ...info } = row;
  return { ...info, data: JSON.parse(snapshot) as Snapshot };
}
function inventory(db: DatabaseSync, schema: string, products: Product[]) {
  const at = todaySZ();
  const rows = new Map(
    db
      .prepare("SELECT * FROM " + schema + ".price_book WHERE site=?")
      .all(site)
      .map((r) => [r.product + ":" + r.variant, r]),
  );
  return products.map(({ product, variant, sku, name, model }) => {
    const row = rows.get(product + ":" + variant);
    const expires = String(row?.expires ?? "");
    const unit = row?.published && row.unit && (!expires || expires >= at) ? Number(row.unit) : null;
    return {
      product,
      variant,
      name,
      sku,
      model,
      unit,
      expires,
      onHand: Number(row?.available ?? 0),
      reserved: Number(row?.reserved ?? 0),
    } satisfies Entry;
  });
}
export function catalogue(ctx: Office, products: Product[]) {
  return read(ctx, false, (db, stock) => ({
    customers: contactRows(db, stock).map((c) => ({ ...c })),
    products: inventory(db, stock, products),
  }));
}
export function issuer(ctx: Office) {
  return read(ctx, false, getIssuer);
}
export function documentDetail(ctx: Office, id: string) {
  return read(ctx, false, (db) => {
    const doc = getDoc(db, id);
    const related = db
      .prepare("SELECT id,number FROM sz_documents WHERE id=? OR source=?")
      .get(doc.source, id) as { id: string; number: string } | undefined;
    return { doc, related };
  });
}
export function register(ctx: Office, page = 1, query = "", customer = "") {
  const search = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
  return read(ctx, false, (db) => {
    const rows = db
      .prepare(
        `SELECT id,number,kind,status,invoice,total,updated,
      json_extract(snapshot,'$.buyer.name') AS name,json_extract(snapshot,'$.buyer.company') AS company,
      json_array_length(snapshot,'$.lines') AS items FROM sz_documents
      WHERE (?='' OR customer=?) AND (number LIKE ? ESCAPE '\\' OR invoice LIKE ? ESCAPE '\\'
        OR name LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\') ORDER BY updated DESC,id LIMIT 31 OFFSET ?`,
      )
      .all(customer, customer, search, search, search, search, (page - 1) * 30) as (Pick<
      Doc,
      "id" | "number" | "kind" | "status" | "invoice" | "total" | "updated"
    > & { name: string; company: string; items: number })[];
    return { more: rows.length > 30, rows: rows.slice(0, 30) };
  });
}
function nextNumber(db: DatabaseSync, type: string) {
  const prefix = "SZ-" + type + "-" + todaySZ().slice(0, 4) + "-";
  const r = db
    .prepare("INSERT INTO sz_numbers VALUES(?,1) ON CONFLICT(prefix) DO UPDATE SET n=n+1 RETURNING n")
    .get(prefix)!;
  return prefix + String(r.n).padStart(5, "0");
}
function validDate(date: string) {
  check(
    /^\d{4}-\d\d-\d\d$/.test(date) &&
      date >= todaySZ() &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date),
    "date",
  );
}
function draft(input: Command, buyer: Contact, entries: Map<string, Entry>, info: Issuer, copy?: Copy) {
  check(input.kind === "quote" || input.kind === "sale");
  check(Array.isArray(input.lines) && input.lines.length >= 1 && input.lines.length <= 100);
  if (input.original)
    check(
      copy && copy.id === input.original && copy.customer === buyer.key && input.kind === "quote",
      "copy",
    );
  const seen = new Set<string>();
  const lines = input.lines.map((line) => {
    check(
      line &&
        typeof line.key === "string" &&
        !seen.has(line.key) &&
        Number.isSafeInteger(line.quantity) &&
        line.quantity > 0 &&
        line.quantity <= 100000,
    );
    seen.add(line.key);
    const p = entries.get(line.key);
    check(p, "missing");
    check(p.unit === line.unit, "stale");
    return { key: line.key, quantity: line.quantity, name: p.name, sku: p.sku, unit: p.unit };
  });
  const expires = input.kind === "quote" ? clean(input.expires, 10) : "";
  if (expires) validDate(expires);
  const discount = input.discount;
  check(typeof discount === "number" && Number.isSafeInteger(discount) && discount >= 0);
  const sum = lines.reduce((s, l) => s + (l.unit ?? 0) * l.quantity, 0);
  check(Number.isSafeInteger(sum) && sum <= 99999999999999 && (discount === 0 || discount < sum));
  const data: Snapshot = {
    buyer,
    lines,
    discount,
    expires,
    issuer: info,
    origin: copy?.reference ?? "",
    payment: clean(input.payment, 400),
    delivery: clean(input.delivery, 400),
  };
  return { data, total: lines.some((l) => l.unit === null) ? null : sum - discount };
}
function insert(
  db: DatabaseSync,
  kind: Doc["kind"],
  data: Snapshot,
  total: number | null,
  now: string,
  original: string | null,
  source: string | null = null,
) {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO sz_documents(id,number,kind,customer,status,source,original,snapshot,total,revision,created,updated)
    VALUES(?,?,?,?,'draft',?,?,?,?,1,?,?)`,
  ).run(
    id,
    nextNumber(db, kind === "quote" ? "QT" : "SO"),
    kind,
    data.buyer.key,
    source,
    original,
    JSON.stringify(data),
    total,
    now,
    now,
  );
  return id;
}

// Keep one on-hand figure in the Waqia price book. A reservation affects sellable units only.
function move(
  db: DatabaseSync,
  schema: string,
  doc: Doc,
  action: "reserve" | "deliver" | "release",
  actor: string,
  at: string,
) {
  for (const line of doc.data.lines) {
    const [product, variant] = line.key.split(":");
    const q = line.quantity;
    const row = db
      .prepare(
        `UPDATE ${schema}.price_book SET reserved=reserved+?,available=available-?,revision=revision+1
      WHERE site=? AND product=? AND variant=? AND ${action === "reserve" ? "available-reserved" : "reserved"}>=? RETURNING *`,
      )
      .get(action === "reserve" ? q : -q, action === "deliver" ? q : 0, site, product, variant, q);
    check(row, "stock");
    const old = db
      .prepare(
        `SELECT snapshot FROM ${schema}.price_history WHERE site=? AND product=? AND variant=? AND revision=?`,
      )
      .get(site, product, variant, Number(row.revision) - 1);
    const copy = JSON.parse(String(old?.snapshot ?? "{}")).copy;
    db.prepare(`INSERT INTO ${schema}.price_history VALUES(?,?,?,?,?,?,?)`).run(
      site,
      product,
      variant,
      row.revision,
      actor,
      at,
      JSON.stringify({ ...row, copy, action, document: doc.number, quantity: q }),
    );
  }
}

export function execute(
  ctx: Office,
  input: Command,
  products: Product[] = [],
  copy?: Copy,
  quotationCompany?: Snapshot["quotationCompany"],
) {
  check(
    input &&
      typeof input.request === "string" &&
      uuid.test(input.request) &&
      Number.isSafeInteger(input.revision),
  );
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return read(ctx, true, (db, stock, actor) => {
    const now = new Date().toISOString();
    const replay = db.prepare("SELECT * FROM sz_events WHERE request=?").get(input.request);
    if (replay) {
      check(actor === replay.actor && replay.fingerprint === fingerprint, "stale");
      return String(replay.document || "");
    }
    function finish(id: string) {
      db.prepare(
        "INSERT INTO sz_events(document,actor,action,at,request,fingerprint) VALUES(?,?,?,?,?,?)",
      ).run(id || null, actor, input.op, now, input.request, fingerprint);
      return id;
    }
    if (input.op === "settings") {
      check(input.issuer);
      check(getIssuer(db).version === input.revision, "stale");
      const info = {
        name: clean(input.issuer.name, 100),
        address: clean(input.issuer.address, 240),
        bank: clean(input.issuer.bank, 400),
      };
      check(info.name && info.address, "issuer");
      db.prepare(
        "INSERT INTO sz_issuer VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,info=excluded.info",
      ).run(input.revision + 1, JSON.stringify(info));
      return finish("");
    }
    const doc = input.id ? getDoc(db, input.id) : null;
    check(input.revision === (doc?.revision ?? 0), "stale");
    const rows = () => new Map(inventory(db, stock, products).map((p) => [keyOf(p), p]));
    if (input.op === "save") {
      check(
        typeof input.customer === "string" &&
          (!doc || (doc.status === "draft" && input.kind === doc.kind && doc.customer === input.customer)),
        "stale",
      );
      const buyer = contactRows(db, stock, input.customer).find((c) => c.key === input.customer);
      check(buyer, "missing");
      if (doc) check(!input.original);
      const { data, total } = draft(input, buyer, rows(), getIssuer(db).info, copy);
      if (input.kind === "quote" && quotationCompany) {
        const { company, address, email, phone, name, signature } = quotationCompany;
        data.quotationCompany = { company, address, email, phone, name, signature };
      }
      if (!doc) return finish(insert(db, input.kind!, data, total, now, input.original || null));
      data.origin = doc.data.origin;
      db.prepare("UPDATE sz_documents SET snapshot=?,total=?,revision=revision+1,updated=? WHERE id=?").run(
        JSON.stringify(data),
        total,
        now,
        doc.id,
      );
      return finish(doc.id);
    }
    check(doc);
    function update(id: string, status: Doc["status"], invoice: string | null) {
      db.prepare("UPDATE sz_documents SET status=?,invoice=?,revision=revision+1,updated=? WHERE id=?").run(
        status,
        invoice,
        now,
        id,
      );
    }
    if (input.op === "cancel") {
      check(["draft", "issued", "accepted", "reserved"].includes(doc.status), "stale");
      if (doc.status === "reserved") move(db, stock, doc, "release", actor, now);
      update(doc.id, "cancelled", doc.invoice);
      return finish(doc.id);
    }
    if (input.op === "deliver") {
      check(doc.kind === "sale" && doc.status === "reserved", "stale");
      move(db, stock, doc, "deliver", actor, now);
      update(doc.id, "delivered", doc.invoice);
      return finish(doc.id);
    }
    check(
      contactRows(db, stock, doc.customer).some((c) => c.key === doc.customer),
      "missing",
    );
    if (doc.kind === "quote") validDate(doc.data.expires);
    if (input.op === "accept") {
      check(doc.status === "issued", "stale");
      update(doc.id, "accepted", null);
      return finish(doc.id);
    }
    check(doc.total !== null && doc.total > 0, "price");
    const quoteSeller = doc.kind === "quote" && doc.data.quotationCompany;
    check(
      (quoteSeller && quoteSeller.company && quoteSeller.address) ||
        (doc.data.issuer.name && doc.data.issuer.address),
      "issuer",
    );
    const latest = rows();
    for (const line of doc.data.lines) {
      const p = latest.get(line.key);
      check(p && p.sku === line.sku, "missing");
      check(p.unit !== null && p.unit === line.unit, "price");
    }
    if (input.op === "issue") {
      check(doc.kind === "quote" && doc.status === "draft", "stale");
      update(doc.id, "issued", null);
      return finish(doc.id);
    }
    let sale = doc;
    if (input.op === "convert") {
      check(doc.kind === "quote" && doc.status === "accepted", "stale");
      // Keep the existing invoice identity and bank details. The signature is for the quote only.
      check(doc.data.issuer.name && doc.data.issuer.address, "issuer");
      const saleData = { ...doc.data };
      delete saleData.quotationCompany;
      const id = insert(db, "sale", saleData, doc.total, now, doc.original, doc.id);
      update(doc.id, "converted", null);
      sale = getDoc(db, id);
    } else check(input.op === "confirm" && doc.kind === "sale" && doc.status === "draft", "stale");
    move(db, stock, sale, "reserve", actor, now);
    update(sale.id, "reserved", nextNumber(db, "INV"));
    return finish(sale.id);
  });
}
