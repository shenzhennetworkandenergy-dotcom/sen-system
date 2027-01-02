import {closeSync,openSync,existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {usdPriceFile,transaction} from "../lib/customers/shenzhen-db.mjs";
import {portalDirectory} from "../lib/waqia/runtime.mjs";
import {usdBookId,readUsdPrices} from "../lib/waqia-usd/price-book.mjs";

// Explicit provisioning only. Never replace a price book or import another currency.
export function migrateUsdPrices(directory){
  transaction(directory,false,db=>db.prepare("SELECT product FROM price_book LIMIT 1").get());
  const file=usdPriceFile(directory,true);
  if(!existsSync(file)){
    closeSync(openSync(file,"wx",0o600));
    const {DatabaseSync}=process.getBuiltinModule("node:sqlite");
    const db=new DatabaseSync(file,{allowExtension:false});
    try{
      db.exec(`PRAGMA synchronous=FULL;
        BEGIN IMMEDIATE;
        PRAGMA application_id=${usdBookId};
        PRAGMA user_version=1;
        CREATE TABLE prices(
          product TEXT PRIMARY KEY, cents INTEGER CHECK(cents BETWEEN 1 AND 9999999999),
          revision INTEGER NOT NULL CHECK(revision>0)
        ) STRICT;
        CREATE TABLE history(
          product TEXT NOT NULL REFERENCES prices(product), revision INTEGER NOT NULL,
          cents INTEGER CHECK(cents BETWEEN 1 AND 9999999999), actor TEXT NOT NULL,
          changed_at TEXT NOT NULL, PRIMARY KEY(product,revision)
        ) STRICT;
        COMMIT;`);
    }finally{db.close()}
  }
  readUsdPrices(directory);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv[2]!=="--portal" || process.platform!=="linux" || process.getuid()===0)
    throw Error("Run as the portal service user with --portal");
  migrateUsdPrices(portalDirectory);
  console.log("Waqia USD price book verified");
}
