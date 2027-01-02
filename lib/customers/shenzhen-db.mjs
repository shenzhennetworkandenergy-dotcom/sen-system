// SEN server only. The application never creates a missing register at request time.
import { closeSync, lstatSync, openSync, realpathSync } from "node:fs"
import { join, resolve } from "node:path"
import { portalDirectory } from "../waqia/runtime.mjs"
import { tmpdir } from "node:os"

export const productionDirectory="/var/lib/sen-erp/shenzhen-customers"
const identityFor=dir=>dir===portalDirectory ? 0x535A5732 : 0x535A5731

function pathFor(directory, name="customers.sqlite") {
  const root=realpathSync(tmpdir())
  if (directory!==productionDirectory && directory!==portalDirectory && !(directory.startsWith(join(root,"sen-sz-")) &&
      resolve(directory,"..")===root)) throw Error("Not a dedicated register directory")
  const folder=lstatSync(directory)
  if (!folder.isDirectory() || folder.isSymbolicLink() || realpathSync(directory)!==directory ||
      (process.platform!=="win32" && (folder.mode & 0o077 || folder.uid!==process.getuid()))) {
    throw Error("Unsafe register directory")
  }
  return join(directory,name)
}

function connect(file) {
  const {DatabaseSync}=process.getBuiltinModule("node:sqlite")
  const db=new DatabaseSync(file,{enableForeignKeyConstraints:true,allowExtension:false})
  db.exec("PRAGMA busy_timeout = 1200; PRAGMA trusted_schema = OFF; PRAGMA synchronous = FULL")
  return db
}

// Provisioning is explicit and exclusive. Refuse any pre-existing file.
export function provision(directory) {
  const file=pathFor(directory)
  closeSync(openSync(file,"wx",0o600))
  const db=connect(file)
  try {
    db.exec(`
      BEGIN IMMEDIATE;
      PRAGMA application_id=${identityFor(directory)};
      PRAGMA user_version=1;
      CREATE TABLE contacts(
        site TEXT NOT NULL CHECK(site='CN-SZ-WAQIA-01'),
        id TEXT NOT NULL, sen_id TEXT, name TEXT NOT NULL, company TEXT NOT NULL,
        email TEXT NOT NULL, phone TEXT NOT NULL, category TEXT NOT NULL, business TEXT NOT NULL,
        follow TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)),
        revision INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL,
        PRIMARY KEY(site,id), UNIQUE(site,sen_id), CHECK(email<>'' OR phone<>'')
      ) STRICT;
      CREATE UNIQUE INDEX exact_email ON contacts(site,email COLLATE NOCASE) WHERE email<>'';
      CREATE UNIQUE INDEX exact_phone ON contacts(site,phone) WHERE phone<>'' AND email='';
      CREATE INDEX recent ON contacts(site,archived,updated DESC);
      CREATE TABLE quotes(
        site TEXT NOT NULL, customer TEXT NOT NULL, id TEXT NOT NULL, product TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100000),
        unit INTEGER NOT NULL CHECK(unit BETWEEN 1 AND 9999999999),
        currency TEXT NOT NULL DEFAULT 'CNY' CHECK(currency='CNY'),
        expires TEXT NOT NULL, created TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('reviewing','approved','quoted','accepted','declined','rejected')),
        order_ref TEXT NOT NULL DEFAULT '', PRIMARY KEY(site,id),
        FOREIGN KEY(site,customer) REFERENCES contacts(site,id)
      ) STRICT;
      CREATE INDEX customer_quotes ON quotes(site,customer,created DESC);
      CREATE UNIQUE INDEX order_refs ON quotes(site,order_ref COLLATE NOCASE) WHERE order_ref<>'';
      CREATE TABLE activity(
        seq INTEGER PRIMARY KEY, site TEXT NOT NULL, customer TEXT NOT NULL, actor TEXT NOT NULL,
        actor_name TEXT NOT NULL, action TEXT NOT NULL, message TEXT NOT NULL, at TEXT NOT NULL,
        FOREIGN KEY(site,customer) REFERENCES contacts(site,id)
      ) STRICT;
      CREATE INDEX customer_activity ON activity(site,customer,seq DESC);
      COMMIT;
    `)
  } finally { db.close() }
}

function existing(directory,name="customers.sqlite") {
  const file=pathFor(directory,name)
  const stat=lstatSync(file)
  if (!stat.isFile() || stat.nlink!==1 || stat.size===0 ||
      (process.platform!=="win32" && (stat.mode&0o077 || stat.uid!==process.getuid()))) throw Error("Unsafe register")
  return file
}

// The USD file lives beside the portal register. Only provisioning may create it.
export function usdPriceFile(directory, create=false) {
  if(directory!==portalDirectory && !directory.startsWith(join(realpathSync(tmpdir()),"sen-sz-connected-")))
    throw Error("Invalid Waqia pricing directory")
  return (create ? pathFor : existing)(directory,"usd-prices.sqlite")
}

// Keep the USD customer register under the same private directory safeguards as USD prices.
export function usdOfficeFile(directory, create=false) {
  usdPriceFile(directory)
  return (create ? pathFor : existing)(directory,"usd-office.sqlite")
}

// Private office documents and the Waqia price book share one atomic SQLite transaction.
// The storefront never attaches or reads the office database.
export function transaction(directory,write,work,inventory="",attachPrices=null) {
  const db=connect(existing(directory))
  try {
    if (db.prepare("PRAGMA application_id").get().application_id!==identityFor(directory) ||
        db.prepare("PRAGMA user_version").get().user_version!==1) throw Error("Unknown register")
    if (inventory && directory!==inventory) {
      if ((directory===productionDirectory)!==(inventory===portalDirectory) || directory===portalDirectory ||
          inventory===productionDirectory) throw Error("Invalid inventory workspace")
      db.prepare("ATTACH DATABASE ? AS stock").run(existing(inventory))
      if (db.prepare("PRAGMA stock.application_id").get().application_id!==identityFor(inventory) ||
          db.prepare("PRAGMA stock.user_version").get().user_version!==1) throw Error("Unknown price book")
      for (const schema of ["main","stock"]) {
        if (!["delete","persist","truncate"].includes(db.prepare("PRAGMA "+schema+".journal_mode").get().journal_mode))
          throw Error("Multi-file transactions require rollback journals")
      }
      db.exec("PRAGMA stock.synchronous=FULL")
    }
    if (attachPrices) attachPrices(db, directory)
    db.exec(write ? "BEGIN IMMEDIATE" : "PRAGMA query_only=ON; BEGIN")
    const output=work(db,inventory && directory!==inventory ? "stock" : "main")
    db.exec("COMMIT")
    return output
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK")
    db.close()
  }
}
