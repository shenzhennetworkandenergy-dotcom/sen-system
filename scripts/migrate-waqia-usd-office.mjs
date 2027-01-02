import { closeSync, openSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { usdOfficeFile } from "../lib/customers/shenzhen-db.mjs";
import { readUsdPrices, attachUsd } from "../lib/waqia-usd/price-book.mjs";
import { portalDirectory } from "../lib/waqia/runtime.mjs";

// An independent register, provisioned once, never created by an HTTP request.
export function migrateUsdOffice(dir) {
  readUsdPrices(dir);
  const file = usdOfficeFile(dir, true);
  const fresh = !existsSync(file);
  if (fresh) closeSync(openSync(file, "wx", 0o600));
  else usdOfficeFile(dir);
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const db = new DatabaseSync(file, { allowExtension: false });
  try {
    if (fresh)
      db.exec(`
      BEGIN IMMEDIATE;
      PRAGMA application_id=0x57514F46;
      PRAGMA user_version=1;
      CREATE TABLE customers (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, company TEXT NOT NULL, country TEXT NOT NULL CHECK(length(country)=2),
        email TEXT NOT NULL COLLATE NOCASE, phone TEXT NOT NULL, address TEXT NOT NULL, source TEXT UNIQUE,
        revision INTEGER NOT NULL, actor TEXT NOT NULL, updated TEXT NOT NULL, CHECK(email<>'' OR phone<>'')
      ) STRICT;
      CREATE UNIQUE INDEX customer_email ON customers(email) WHERE email<>'';
      CREATE UNIQUE INDEX customer_phone ON customers(phone) WHERE phone<>'' AND email='';
      CREATE TABLE quotations (
        seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, customer TEXT NOT NULL REFERENCES customers(id),
        actor TEXT NOT NULL, created TEXT NOT NULL, request TEXT UNIQUE NOT NULL, currency TEXT NOT NULL CHECK(currency='USD'),
        total INTEGER NOT NULL CHECK(total>0), snapshot TEXT NOT NULL
      ) STRICT;
      CREATE INDEX quotes_by_customer ON quotations(customer,seq DESC);
      COMMIT;
    `);
    if (
      db.prepare("PRAGMA application_id").get().application_id !== 0x57514f46 ||
      db.prepare("PRAGMA user_version").get().user_version !== 1
    )
      throw Error("Unknown USD office register");
    db.prepare("SELECT id,revision FROM customers LIMIT 1").get();
    db.prepare("SELECT seq,snapshot FROM quotations LIMIT 1").get();
    // Additive and repeatable, including registers already issued by the first release.
    attachUsd(db,dir);
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS usd.public_contact (
        id INTEGER PRIMARY KEY CHECK(id=1), address TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS usd_company (
        id INTEGER PRIMARY KEY CHECK(id=1), address TEXT NOT NULL, email TEXT NOT NULL,
        phone TEXT NOT NULL, manager TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS usd_signatures (
        manager TEXT PRIMARY KEY, image TEXT NOT NULL, actor TEXT NOT NULL
      ) STRICT;
      COMMIT;`);
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] !== "--portal" || process.platform !== "linux" || process.getuid() === 0)
    throw Error("Run as the portal service user with --portal");
  migrateUsdOffice(portalDirectory);
  console.log("USD office register verified");
}
