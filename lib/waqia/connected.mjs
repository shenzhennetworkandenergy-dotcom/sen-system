import { chineseCopy } from "./catalogue.mjs";
import { attachUsd, writeUsd } from "../waqia-usd/price-book.mjs";
import { transaction as registerTransaction, productionDirectory } from "../customers/shenzhen-db.mjs";
import { site, hqActor, uuid, money } from "../customers/shenzhen-scope.ts";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const office = "sen.localhost:46300";
export const shop = "127.0.0.1:46302";
import { productionPortal } from "./runtime.mjs";
export { localOnly, source, workspace, connected, productionPortal } from "./runtime.mjs";
const prefix=productionPortal(process.env)?"__Host-":"";
export const sessionCookie = prefix+"sz_waqia_customer";
export const challengeCookie = prefix+"sz_waqia_verification";

function transaction(dir,write,work,withUsd=false) {
  if(dir===productionDirectory) throw Error("Refusing the existing register");
  return registerTransaction(dir,write,work,"",withUsd?attachUsd:null);
}
export function withinLimit(dir,key,limit,now=Date.now()) {
  return transaction(dir,true,db=>{
    db.prepare("DELETE FROM portal_limits WHERE until<=?").run(now);
    const row=db.prepare(`INSERT INTO portal_limits VALUES(?,?,1)
      ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits`).get(digest(key),now+300000);
    return row.hits <= limit;
  });
}
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
const stamp = () => new Date().toISOString();
const key = () => randomBytes(32).toString("base64url");
const digest = token => createHash("sha256").update(String(token || "")).digest("hex");
function must(condition, code="invalid") { if (!condition) throw Error(code); }
function audit(db, id, name, action, message) {
  db.prepare("INSERT INTO activity(site,customer,actor,actor_name,action,message,at) VALUES(?,?,?,?,?,?,?)")
    .run(site,id,id,name,action,message,stamp());
}

// PIN verification and sessions are separate from SEN HQ credentials.
// Matching a manually recorded email must never grant access to its history.
function member(db, email) {
  return db.prepare(`SELECT p.*, c.name FROM portal_users p JOIN contacts c
    ON c.site=p.site AND c.id=p.customer AND c.email=p.email
    WHERE p.site=? AND p.email=? AND c.archived=0`).get(site,email);
}
export function hasAccount(dir,email) {
  return transaction(dir,false,db => Boolean(member(db,email)));
}
export function startCode(dir,email,hash) {
  const token=key();
  transaction(dir,true,db=>{
    db.prepare("DELETE FROM challenges WHERE site=? AND (expires<=? OR email=?)").run(site,Date.now(),email);
    db.prepare("INSERT INTO challenges(site,email,token,digest,expires) VALUES(?,?,?,?,?)")
      .run(site,email,digest(token),hash(token),Date.now()+300000);
  });
  return token;
}
export function pending(dir,token) {
  if(!token) return null;
  return transaction(dir,false,db=>{
    const r=db.prepare("SELECT email,digest,attempts,expires FROM challenges WHERE site=? AND token=?").get(site,digest(token));
    if(!r || r.attempts>=5 || r.expires<=Date.now()) return null;
    return {email:r.email, returning:r.digest==="login"};
  });
}
function grant(db,customer) {
  const token=key();
  db.prepare("DELETE FROM portal_sessions WHERE site=? AND expires<=?").run(site,Date.now());
  db.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?)").run(digest(token),site,customer,Date.now()+8*3600000);
  return token;
}
function equal(a,b) {
  const actual=Buffer.from(a), expected=Buffer.from(b);
  return actual.length===expected.length && timingSafeEqual(actual,expected);
}
export function verifyCode(dir,token,email,hash,verifier) {
  return transaction(dir,true,db=>{
    const row=db.prepare("SELECT * FROM challenges WHERE site=? AND token=? AND email=?").get(site,digest(token),email);
    if(!row || row.expires<=Date.now() || row.attempts>=5) return null;
    if(!equal(row.digest,hash)) {
      db.prepare("UPDATE challenges SET attempts=attempts+1 WHERE site=? AND token=?").run(site,row.token);
      return null;
    }
    db.prepare("DELETE FROM challenges WHERE site=? AND token=?").run(site,row.token);
    const old=member(db,email);
    if(old) {
      db.prepare("DELETE FROM portal_sessions WHERE site=? AND customer=?").run(site,old.customer);
      db.prepare("UPDATE portal_users SET verifier=?,failed=0,locked=0 WHERE site=? AND customer=?")
        .run(verifier,site,old.customer);
      audit(db,old.customer,old.name,"portal","Customer PIN reset after email verification");
      return grant(db,old.customer);
    }
    if(db.prepare("SELECT 1 FROM contacts WHERE site=? AND email=? COLLATE NOCASE").get(site,email) ||
       db.prepare("SELECT 1 FROM portal_users WHERE site=? AND email=?").get(site,email)) return null;
    const id=randomUUID(), name=email.split("@")[0].slice(0,100);
    db.prepare(`INSERT INTO contacts(site,id,name,company,email,phone,category,business,updated)
      VALUES(?,?,?,'',?,'','','',?)`).run(site,id,name,email,stamp());
    db.prepare("INSERT INTO portal_users(site,customer,email,verifier) VALUES(?,?,?,?)").run(site,id,email,verifier);
    audit(db,id,name,"portal","Shenzhen Waqia · Verified email registration");
    return grant(db,id);
  });
}
export function login(dir,email,verifier) {
  return transaction(dir,true,db=>{
    const account=member(db,email);
    if(!account || account.locked>Date.now()) return null;
    if(!equal(account.verifier,verifier)) {
      const count=account.failed+1;
      db.prepare("UPDATE portal_users SET failed=?, locked=? WHERE site=? AND customer=?")
        .run(count>=5 ? 0 : count,count>=5 ? Date.now()+900000 : 0,site,account.customer);
      return null;
    }
    db.prepare("UPDATE portal_users SET failed=0,locked=0 WHERE site=? AND customer=?").run(site,account.customer);
    return grant(db,account.customer);
  });
}
export function logout(dir,token) {
  transaction(dir,true,db=>db.prepare("DELETE FROM portal_sessions WHERE site=? AND token=?").run(site,digest(token)));
}
function authenticated(db,token) {
  return db.prepare(`SELECT c.id,c.email,c.name,c.company FROM portal_sessions s
    JOIN portal_users p ON p.site=s.site AND s.customer=p.customer
    JOIN contacts c ON c.id=p.customer AND c.site=p.site AND c.email=p.email
    WHERE s.site=? AND s.token=? AND s.expires>? AND c.archived=0`).get(site,digest(token),Date.now());
}
export function customer(dir,token) {
  if(!token) return null;
  return transaction(dir,false,db=>{
    const c=authenticated(db,token);
    if(!c) return null;
    const quotes=db.prepare(`SELECT q.id,q.product,q.quantity,q.unit,q.expires,q.state,q.created FROM quotes q
      JOIN quote_lines l ON l.site=q.site AND l.customer=q.customer AND l.quote=q.id
      WHERE q.site=? AND q.customer=? ORDER BY q.created DESC LIMIT 100`).all(site,c.id);
    return {...c,role:"customer",quotes};
  });
}

export function parseFen(s) {
  if(s==="") return null;
  must(typeof s==="string" && /^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(s),"price");
  const [whole,frac=""]=s.split(".");
  const n=Number(whole)*100+Number(frac.padEnd(2,"0"));
  must(n>0,"price");
  return n;
}
function current(db,product,variant) {
  return db.prepare("SELECT * FROM price_book WHERE site=? AND product=? AND variant=?").get(site,product,variant);
}
function priceRows(db) {
  // Pair localized listing text with the exact published revision. Legacy snapshots have no copy.
  return new Map(db.prepare(`SELECT p.*,h.snapshot FROM price_book p
    LEFT JOIN price_history h USING(site,product,variant,revision) WHERE p.site=?`).all(site)
    .map(({snapshot,...row})=>[row.product+":"+row.variant,{...row,copy:JSON.parse(snapshot||"{}").copy||{}}]));
}
export function adminPrices(dir,session) {
  must(hqActor(session),"denied");
  return transaction(dir,false,priceRows);
}
// A variable product can already have a USD card before it has a sellable RMB SKU.
export function setProductUsd(dir,session,{product,usd,usdRevision}) {
  const actor=hqActor(session);
  must(actor,"denied");
  must(uuid.test(product));
  const cents=parseFen(usd);
  return transaction(dir,true,db=>writeUsd(db,product,cents,usdRevision,actor.id,stamp()),true);
}
export function setPrice(dir,session,input) {
  const actor=hqActor(session);
  must(actor,"denied");
  const {product,variant,expires,available,revision,published}=input;
  must(uuid.test(product) && (variant===""||uuid.test(variant)) && ["1","0"].includes(published));
  const unit=parseFen(input.unit);
  const withUsd=input.usd!==undefined || input.usdRevision!==undefined;
  const cents=withUsd?parseFen(input.usd):null;
  must(/^(0|[1-9]\d{0,5})$/.test(available) && Number(available)<=100000);
  return transaction(dir,true,db=>{
    const old=current(db,product,variant);
    must(String(old?.revision??0)===revision,"stale");
    must(Number(available)>=(old?.reserved??0),"stock");
    const rev=Number(revision)+1;
    const previous=old&&db.prepare("SELECT snapshot FROM price_history WHERE site=? AND product=? AND variant=? AND revision=?")
      .get(site,product,variant,old.revision);
    const previousCopy=JSON.parse(previous?.snapshot||"{}").copy;
    const copy=input.copy===undefined ? previousCopy : chineseCopy(input.copy);
    if(copy?.zhSpecs && copy.zhSpecs.split("\n").some(line=>!/^([^:：]{1,90})[:：]\s*(.+)$/u.test(line)))throw Error("invalid");
    if(withUsd){
      writeUsd(db,product,cents,input.usdRevision,actor.id,stamp());
      // Editing only USD must not create an RMB offer, invalidate a quote, or
      // force renewal of an expired RMB price.
      const sameCopy=JSON.stringify(copy??{})===JSON.stringify(previousCopy??{});
      if(sameCopy && (old?.unit??null)===unit && Number(available)===(old?.available??0) &&
         expires===(old?.expires??"") && (!old || Number(published)===old.published))
        return old?.revision??0;
    }
    must(expires==="" || (/^\d{4}-\d\d-\d\d$/.test(expires) && expires>=today() &&
      Number.isFinite(Date.parse(expires)) && new Date(expires).toISOString().startsWith(expires)),"date");
    db.prepare(`INSERT INTO price_book(site,product,variant,unit,available,expires,published,revision)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(site,product,variant) DO UPDATE SET
      unit=excluded.unit,available=excluded.available,expires=excluded.expires,
      published=excluded.published, revision=excluded.revision`)
      .run(site,product,variant,unit,Number(available),expires,Number(published),rev);
    db.prepare("INSERT INTO price_history VALUES(?,?,?,?,?,?,?)")
      .run(site,product,variant,rev,actor.id,stamp(),JSON.stringify({...current(db,product,variant),copy}));
    return rev;
  },withUsd);
}
function salePrice(row) {
  return row?.published && (!row.expires || row.expires>=today()) ? row.unit : null;
}
export function offers(dir,products,catalogue=false,detail="") {
  if(catalogue) return transaction(dir,false,db=>{
    const rows=priceRows(db);
    return products.map(p=>{
      const row=rows.get(p.product+":"+p.variant);
      const price=p.displayOnly ? null : salePrice(row);
      const copy=p.id===detail?row?.copy:{zhName:row?.copy?.zhName};
      return {...p,copy,price,revision:price===null?0:row.revision,available:price===null?0:row.available-(row.reserved??0)};
    });
  });
  return transaction(dir,false,db=>products.flatMap(p=>{
    const row=current(db,p.product,p.variant);
    if(!row?.published) return [];
    const price=salePrice(row);
    return [{...p,price,revision:row.revision,available:price===null ? 0 : row.available-(row.reserved??0)}];
  }));
}

// Each requested SKU becomes one SEN quotation in review. No posting, reservation or BDT fallback.
export function requestQuotes(dir,token,lines,catalog,request,kind="quote") {
  must(kind==="quote"||kind==="order"&&lines.length===1);
  must(uuid.test(request) && Array.isArray(lines) && lines.length>0 && lines.length<=30);
  return transaction(dir,true,db=>{
    const c=authenticated(db,token);
    must(c,"login");
    if (db.prepare("SELECT 1 FROM quote_lines WHERE site=? AND customer=? AND request=?").get(site,c.id,request)) return;
    const seen=new Set(), now=stamp();
    const expiry=new Date(Date.parse(today())+7*86400000).toISOString().slice(0,10);
    for(const line of lines) {
      const p=catalog.find(item=>item.id===line.id);
      must(p && !p.displayOnly && !seen.has(p.id) && Number.isSafeInteger(line.quantity) && line.quantity>0);
      seen.add(p.id);
      const row=current(db,p.product,p.variant), price=salePrice(row);
      must(price && line.revision===row.revision && line.quantity<=row.available-(row.reserved??0) && Number.isSafeInteger(price*line.quantity),"stale");
      const ref=(kind==="order"?"SZ-OR-":"SZ-Q-")+randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
      const name=(p.sku+" · "+p.name).slice(0,160);
      db.prepare(`INSERT INTO quotes(site,customer,id,product,quantity,unit,expires,state,created)
        VALUES(?,?,?,?,?,?,?,'reviewing',?)`).run(site,c.id,ref,name,line.quantity,price,
          row.expires && row.expires<expiry ? row.expires : expiry,now);
      db.prepare("INSERT INTO quote_lines VALUES(?,?,?,?,?,?,?)").run(site,c.id,request,ref,p.product,p.variant,row.revision);
      audit(db,c.id,c.name,"quote",(kind==="order"?"Website order request · ":"Website request · ")+ref+" · "+name+" · "+money(price*line.quantity));
    }
    db.prepare("UPDATE contacts SET updated=?,revision=revision+1 WHERE site=? AND id=?").run(now,site,c.id);
  });
}
