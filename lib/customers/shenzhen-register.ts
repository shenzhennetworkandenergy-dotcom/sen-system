import { randomUUID } from "node:crypto";
import { canTransitionQuotation } from "../quotations/workflow.ts";
import { filters, hqActor, money, site, uuid, type Contact, type Detail, type Fields, type Listing, type Quote, type Session } from "./shenzhen-scope.ts";
import { transaction } from "./shenzhen-db.mjs";

type Statement = {
  get(...values:(string|number)[]): unknown;
  all(...values:(string|number)[]): unknown[];
  run(...values:(string|number|null)[]): {changes: number};
};
type Database = { prepare: (query: string) => Statement };
type Selection = {senId?: string; category?: {id:string; name:string}};

export class RegisterError extends Error {}
function check(ok:unknown, code="invalid"): asserts ok {
  if (!ok) throw new RegisterError(code);
}
function clean(input:unknown, limit:number, required=false) {
  check(typeof input==="string");
  const value=input.trim();
  check(value.length<=limit && (!required || value) && !/[\p{Cc}]/u.test(value.replace(/[\r\n\t]/g,"")));
  return value;
}
function validDate(input:string, today:string) {
  check(/^\d{4}-\d\d-\d\d$/.test(input) && input>=today && Number.isFinite(Date.parse(input)) &&
    new Date(input).toISOString().slice(0,10)===input, "date");
  return input;
}
function shenzhenDate() {
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
function contactFields(form:Fields) {
  const name=clean(form.name,100,true), company=clean(form.company,140);
  const email=clean(form.email,200).toLowerCase();
  const phone=clean(form.phone,32).replace(/[ ()-]/g,"");
  check(!/[\r\n\t]/.test(name+company));
  check((phone||email) && (!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) &&
    (!phone || /^\+?\d{6,18}$/.test(phone)),"contact");
  return {name,company,phone,email};
}
function requireActor(session:Session) {
  const actor=hqActor(session);
  check(actor && actor.site===site,"denied");
  return actor;
}
function openCount() {
  // One date for the entire request, even if Shanghai midnight passes mid-query.
  return {sql:"(SELECT count(*) FROM quotes q WHERE q.site=c.site AND q.customer=c.id AND q.state IN ('reviewing','approved','quoted') AND q.expires>=?)"};
}
const pageSize=20;
export function listContacts(directory:string, session:Session, input:Fields):Listing {
  requireActor(session);
  const today=shenzhenDate();
  const search=clean(input.q??"",100), filter=input.filter||"all";
  check(filters.some(option=>option===filter));
  const page=Number(input.page||1);
  check(Number.isSafeInteger(page) && page>=1 && page<1000000);
  const category=input.category||"";
  check(!category || uuid.test(category));
  return transaction(directory,false,(db:Database)=>{
    const {sql}=openCount();
    const counts=db.prepare(`SELECT count(*) FILTER(WHERE archived=0) AS total,
      count(*) FILTER(WHERE archived=1) AS archived,
      count(*) FILTER(WHERE archived=0 AND follow<>'') AS follow,
      count(*) FILTER(WHERE archived=0 AND follow<>'' AND follow<?) AS overdue,
      COALESCE(sum(${sql}) FILTER(WHERE archived=0),0) AS open
      FROM contacts c WHERE site=?`).get(today,today,site) as Pick<Listing,"total"|"archived"|"follow"|"overdue"|"open">;
    const clauses=["c.site=?", "c.archived=?"];
    const values:(string|number)[]=[site,filter==="archived"?1:0];
    if (filter==="follow") clauses.push("c.follow<>''");
    if (filter==="open") { clauses.push(sql+">0"); values.push(today); }
    if (category) { clauses.push("c.category=?"); values.push(category); }
    if (search) {
      clauses.push("instr(lower(c.name||char(10)||c.company||char(10)||c.email||char(10)||c.phone||char(10)||c.id),lower(?))>0");
      values.push(search);
    }
    const where=clauses.join(" AND ");
    const {n}=db.prepare("SELECT count(*) n FROM contacts c WHERE "+where).get(...values) as {n:number};
    const pages=Math.max(1,Math.ceil(n/pageSize)), current=Math.min(pages,page);
    const sort=filter==="follow" ? "c.follow,c.id" : "c.updated DESC,c.id";
    const rows=db.prepare(`SELECT c.id,c.name,c.company,c.business,c.archived,c.follow,
      c.sen_id IS NOT NULL AS linked, COALESCE(NULLIF(c.email,''),c.phone) AS contact,
      ${sql} AS open FROM contacts c WHERE ${where}
      ORDER BY ${sort} LIMIT ? OFFSET ?`).all(today,...values,pageSize,(current-1)*pageSize) as Listing["rows"];
    // Node SQLite returns null-prototype rows. Only pass plain records to the client.
    return {...counts,matches:n,page:current,pages,today,rows:rows.map(row=>({...row}))};
  });
}

export function linkedContactId(directory:string,session:Session,senId:string) {
  requireActor(session);
  check(uuid.test(senId),"denied");
  return transaction(directory,false,(db:Database)=>{
    const found=db.prepare("SELECT id FROM contacts WHERE site=? AND sen_id=?").get(site,senId) as {id:string}|undefined;
    return found?.id;
  });
}

function lookup(db:Database,id:string) {
  check(uuid.test(id),"denied");
  const contact=db.prepare("SELECT * FROM contacts WHERE site=? AND id=?").get(site,id) as Contact|undefined;
  check(contact,"denied");
  return contact;
}
export function detail(directory:string,session:Session,id:string,offset=0):Detail {
  requireActor(session);
  check(Number.isSafeInteger(offset) && offset>=0 && offset<1000000);
  return transaction(directory,false,(db:Database)=>{
    const contact=lookup(db,id);
    const quotes=db.prepare("SELECT * FROM quotes WHERE site=? AND customer=? ORDER BY created DESC,id").all(site,id) as Quote[];
    const history=db.prepare("SELECT actor_name,action,message,at FROM activity WHERE site=? AND customer=? ORDER BY seq DESC LIMIT 21 OFFSET ?").all(site,id,offset) as Detail["history"];
    return {contact,quotes,history:history.slice(0,20),more:history.length>20,today:shenzhenDate()};
  });
}

function quoteChange(db:Database,id:string,form:Fields,today:string,now:string) {
  if (form.op==="quote") {
    const product=clean(form.product,160,true);
    const expires=validDate(form.expires,today);
    check(/^[1-9]\d{0,5}$/.test(form.quantity) && Number(form.quantity)<=100000);
    check(/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(form.price),"price");
    const [whole,fraction=""]=form.price.split(".");
    const unit=Number(whole)*100+Number(fraction.padEnd(2,"0"));
    const quantity=Number(form.quantity);
    check(unit>0 && Number.isSafeInteger(unit*quantity),"price");
    const ref="SZ-Q-"+randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
    db.prepare(`INSERT INTO quotes(site,customer,id,product,quantity,unit,expires,state,created)
      VALUES (?,?,?,?,?,?,?,'reviewing',?)`).run(site,id,ref,product,quantity,unit,expires,now);
    return "Quotation prepared · "+ref+" · "+money(unit*quantity);
  }
  const quote=db.prepare("SELECT * FROM quotes WHERE site=? AND customer=? AND id=?").get(site,id,form.ref||"") as Quote|undefined;
  check(quote,"denied");
  if (form.op==="order") {
    const orderRef=clean(form.orderRef,60,true);
    check(/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(orderRef) && quote.state==="accepted" && !quote.order_ref);
    db.prepare("UPDATE quotes SET order_ref=? WHERE site=? AND customer=? AND id=?").run(orderRef,site,id,quote.id);
    return "Order reference recorded · "+orderRef+" · "+quote.id;
  }
  const actions={approve:"approved",issue:"quoted",accept:"accepted",decline:"declined",reject:"rejected"} as const;
  check(Object.hasOwn(actions,form.op),"denied");
  const transition=form.op as keyof typeof actions;
  check(canTransitionQuotation(quote.state,transition,quote.expires,today));
  check(transition==="reject" || transition==="decline" || quote.expires>=today,"expired");
  db.prepare("UPDATE quotes SET state=? WHERE site=? AND customer=? AND id=?").run(actions[transition],site,id,quote.id);
  return quote.id+" · "+(transition==="issue"?"marked as issued":actions[transition]);
}

export function save(directory:string,session:Session,form:Fields,choice:Selection={}):string {
  const actor=requireActor(session);
  const now=new Date().toISOString(), today=shenzhenDate();
  try {
    return transaction(directory,true,(db:Database)=>{
      const audit=(id:string,message:string)=>{
        db.prepare("INSERT INTO activity(site,customer,actor,actor_name,action,message,at) VALUES (?,?,?,?,?,?,?)")
          .run(site,id,actor.id,actor.label,form.op,message,now);
        return id;
      };
      if (form.op==="create") {
        const {name,company,email,phone}=contactFields(form);
        check(!form.id && (!form.senId || (uuid.test(form.senId) && choice.senId===form.senId)),"denied");
        check(!form.category || (uuid.test(form.category) && choice.category?.id===form.category));
        const id=randomUUID();
        db.prepare(`INSERT INTO contacts(site,id,sen_id,name,company,email,phone,category,business,updated)
          VALUES (?,?,?,?,?,?,?,?,?,?)`).run(site,id,choice.senId||null,name,company,email,phone,
          choice.category?.id||"",choice.category?.name||"",now);
        return audit(id,choice.senId?"Linked to a selected SEN customer":"Customer added in Shenzhen");
      }
      const c=lookup(db,form.id);
      check(String(c.revision)===form.revision,"stale");
      check(c.archived ? form.op==="restore" : form.op!=="restore","denied");
      let message:string;
      if (form.op==="contact") {
        const {name,company,email,phone}=contactFields(form);
        check(!form.category || (uuid.test(form.category) && (choice.category?.id===form.category || form.category===c.category)));
        const business=form.category===c.category ? c.business : choice.category?.name||"";
        db.prepare("UPDATE contacts SET name=?,company=?,email=?,phone=?,category=?,business=? WHERE site=? AND id=?")
          .run(name,company,email,phone,form.category||"",business,site,c.id);
        message="Shenzhen contact updated";
      } else if (form.op==="note") {
        message=clean(form.note,1200,true);
        if (form.follow) {
          db.prepare("UPDATE contacts SET follow=? WHERE site=? AND id=?").run(validDate(form.follow,today),site,c.id);
          message+="\nNext follow-up · "+form.follow;
        }
      } else if (form.op==="complete") {
        check(c.follow);
        db.prepare("UPDATE contacts SET follow='' WHERE site=? AND id=?").run(site,c.id);
        message="Follow-up completed · "+c.follow;
      } else if (form.op==="archive" || form.op==="restore") {
        db.prepare("UPDATE contacts SET archived=? WHERE site=? AND id=?").run(form.op==="archive"?1:0,site,c.id);
        message=form.op==="archive"?"Archived in Shenzhen":"Restored in Shenzhen";
      } else {
        message=quoteChange(db,c.id,form,today,now);
      }
      const updated=db.prepare("UPDATE contacts SET updated=?,revision=revision+1 WHERE site=? AND id=? AND revision=?")
        .run(now,site,c.id,c.revision);
      check(updated.changes===1,"stale");
      return audit(c.id,message);
    });
  } catch(error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) throw new RegisterError("duplicate");
    throw error;
  }
}
