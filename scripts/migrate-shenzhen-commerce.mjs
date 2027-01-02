// Explicit, idempotent upgrade of two existing registers. Never run on a web request.
import { transaction, productionDirectory } from "../lib/customers/shenzhen-db.mjs";
import { portalDirectory } from "../lib/waqia/runtime.mjs";
import { pathToFileURL } from "node:url";

export function migrateCommerce(office, inventory) {
  transaction(
    office,
    true,
    (db, stock) => {
      if (
        !db
          .prepare("PRAGMA " + stock + ".table_info(price_book)")
          .all()
          .some((r) => r.name === "reserved")
      ) {
        db.exec(
          "ALTER TABLE " +
            stock +
            ".price_book ADD COLUMN reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved BETWEEN 0 AND available)",
        );
      }
      db.exec(`
      CREATE TABLE IF NOT EXISTS sz_documents(
        id TEXT PRIMARY KEY, number TEXT UNIQUE NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('quote','sale')),
        customer TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','issued','accepted','converted','reserved','delivered','cancelled')),
        source TEXT UNIQUE REFERENCES sz_documents(id), invoice TEXT UNIQUE, original TEXT,
        snapshot TEXT NOT NULL, total INTEGER CHECK(total>=0), revision INTEGER NOT NULL,
        created TEXT NOT NULL, updated TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS sz_customer_docs ON sz_documents(customer,updated DESC);
      CREATE INDEX IF NOT EXISTS sz_recent_docs ON sz_documents(updated DESC);
      CREATE TABLE IF NOT EXISTS sz_numbers(prefix TEXT PRIMARY KEY, n INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS sz_issuer(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, info TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS sz_events(
        seq INTEGER PRIMARY KEY, document TEXT REFERENCES sz_documents(id), actor TEXT NOT NULL,
        action TEXT NOT NULL, at TEXT NOT NULL, request TEXT UNIQUE NOT NULL, fingerprint TEXT NOT NULL
      ) STRICT;
    `);
    },
    inventory,
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (
    process.argv[2] !== "--upgrade-office-and-portal" ||
    process.platform !== "linux" ||
    process.getuid() === 0 ||
    process.env.SEN_SHENZHEN_TEST_DIR
  )
    throw Error("Expected the dedicated SEN service user and explicit migration option");
  migrateCommerce(productionDirectory, portalDirectory);
}
