import {usdPriceFile} from "../customers/shenzhen-db.mjs";

// A public Waqia card represents one SEN product, regardless of RMB SKU or slug changes.
export const usdBookId=0x57555344;
function verify(db,schema){
  if(db.prepare("PRAGMA "+schema+".application_id").get().application_id!==usdBookId ||
     db.prepare("PRAGMA "+schema+".user_version").get().user_version!==1)throw Error("Unknown USD price book");
}

export function attachUsd(db,dir){
  db.prepare("ATTACH DATABASE ? AS usd").run(usdPriceFile(dir));
  verify(db,"usd");
  // Both files must commit or roll back together, including across process restarts.
  for(const schema of ["main","usd"]){
    if(!["delete","persist","truncate"].includes(db.prepare("PRAGMA "+schema+".journal_mode").get().journal_mode))
      throw Error("Price updates require rollback journals");
  }
  db.exec("PRAGMA usd.synchronous=FULL");
}

export function readUsdPrices(dir){
  const {DatabaseSync}=process.getBuiltinModule("node:sqlite");
  const db=new DatabaseSync(usdPriceFile(dir),{readOnly:true,allowExtension:false});
  try{
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1200; PRAGMA query_only=ON");
    verify(db,"main");
    return new Map(db.prepare(`SELECT product,cents,revision FROM prices`).all()
      .map(row=>[row.product,{cents:row.cents,revision:row.revision}]));
  }finally{db.close()}
}

// Called only inside the central admin price transaction. Keep a tombstone on clear
// so a stale form cannot restore an old amount.
export function writeUsd(db,product,cents,expected,actor,at){
  const old=db.prepare("SELECT cents,revision FROM usd.prices WHERE product=?").get(product);
  if(String(old?.revision??0)!==expected)throw Error("stale");
  if((old?.cents??null)===cents)return;
  const revision=(old?.revision??0)+1;
  db.prepare(`INSERT INTO usd.prices(product,cents,revision) VALUES(?,?,?)
    ON CONFLICT(product) DO UPDATE SET cents=excluded.cents,revision=excluded.revision`).run(product,cents,revision);
  db.prepare("INSERT INTO usd.history(product,revision,cents,actor,changed_at) VALUES(?,?,?,?,?)")
    .run(product,revision,cents,actor,at);
}

// This projection excludes office, customer and signature records.
export function publicContact(dir) {
  const {DatabaseSync}=process.getBuiltinModule("node:sqlite");
  const db=new DatabaseSync(usdPriceFile(dir),{readOnly:true,allowExtension:false});
  try {
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1200; PRAGMA query_only=ON");
    verify(db,"main");
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='public_contact'").get())return;
    const row=db.prepare("SELECT address,email,phone FROM public_contact WHERE id=1").get();
    if(row)return {address:row.address,email:row.email,phone:row.phone};
  }finally{db.close()}
}
