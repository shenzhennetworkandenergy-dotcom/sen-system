// Both paths require exclusive creation. No upgrades or imports.
import { portalDirectory } from "../../lib/waqia/runtime.mjs";
import { migrateUsdPrices } from "../../scripts/migrate-waqia-usd-prices.mjs";
import { mkdtempSync, realpathSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { provision, transaction } from "../../lib/customers/shenzhen-db.mjs";

export function newWorkspace() {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), "sen-sz-connected-"));
  return initialize(dir);
}

export function initializePortal() {
  if (process.platform!=="linux" || process.getuid()===0) throw Error("Run as the dedicated service user");
  mkdirSync(portalDirectory, {mode:0o700});
  return initialize(portalDirectory);
}
function initialize(dir) {
  provision(dir);
  transaction(dir, true, db => db.exec(`
    CREATE TABLE portal_limits (
      bucket TEXT PRIMARY KEY, until INTEGER NOT NULL, hits INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE portal_users (
      site TEXT NOT NULL, customer TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE,
      verifier TEXT NOT NULL, failed INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(site,customer), UNIQUE(site,email), FOREIGN KEY(site,customer) REFERENCES contacts(site,id)
    ) STRICT;
    CREATE TABLE challenges (
      token TEXT PRIMARY KEY, email TEXT NOT NULL, digest TEXT NOT NULL, expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0, site TEXT NOT NULL CHECK(site='CN-SZ-WAQIA-01'), UNIQUE(site,email)
    ) STRICT;
    CREATE TABLE portal_sessions (
      token TEXT PRIMARY KEY, site TEXT NOT NULL, customer TEXT NOT NULL, expires INTEGER NOT NULL,
      FOREIGN KEY(site,customer) REFERENCES portal_users(site,customer)
    ) STRICT;
    CREATE INDEX by_customer ON portal_sessions(site,customer);
    CREATE TRIGGER revoke_portal AFTER UPDATE OF archived,email ON contacts
      WHEN NEW.archived!=OLD.archived OR NEW.email!=OLD.email BEGIN
        DELETE FROM portal_sessions WHERE customer=OLD.id AND site=OLD.site;
        DELETE FROM challenges WHERE site=OLD.site AND email=OLD.email;
      END;
    CREATE TABLE price_book (
      site TEXT NOT NULL CHECK(site='CN-SZ-WAQIA-01'), product TEXT NOT NULL, variant TEXT NOT NULL,
      unit INTEGER CHECK(unit BETWEEN 1 AND 9999999999), currency TEXT NOT NULL DEFAULT 'CNY' CHECK(currency='CNY'),
      available INTEGER NOT NULL CHECK(available BETWEEN 0 AND 100000), expires TEXT NOT NULL,
      published INTEGER NOT NULL CHECK(published IN(0,1)), revision INTEGER NOT NULL, PRIMARY KEY(site,product,variant)
    ) STRICT;
    CREATE TABLE price_history (
      site TEXT NOT NULL, product TEXT NOT NULL, variant TEXT NOT NULL, revision INTEGER NOT NULL,
      actor TEXT NOT NULL, at TEXT NOT NULL, snapshot TEXT NOT NULL, PRIMARY KEY(site,product,variant,revision),
      FOREIGN KEY(site,product,variant) REFERENCES price_book(site,product,variant)
    ) STRICT;
    CREATE TABLE quote_lines (
      site TEXT NOT NULL, customer TEXT NOT NULL, request TEXT NOT NULL, quote TEXT NOT NULL,
      product TEXT NOT NULL, variant TEXT NOT NULL, revision INTEGER NOT NULL,
      PRIMARY KEY(site,customer,request,product,variant), UNIQUE(site,quote),
      FOREIGN KEY(site,customer) REFERENCES contacts(site,id), FOREIGN KEY(site,quote) REFERENCES quotes(site,id),
      FOREIGN KEY(site,product,variant,revision) REFERENCES price_history(site,product,variant,revision)
    ) STRICT;
  `));
  migrateUsdPrices(dir);
  return dir;
}
