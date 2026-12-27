import { DatabaseSync } from "node:sqlite"
import { createWorkspace, check } from "./operations.mjs"
import { products } from "./catalog.mjs"

// One disposable database for this local Next process. Browser sign-in and
// OTP state never enter it. There is no URL, SQL migration or live adapter.
export function sandboxDatabase(){
  const db=new DatabaseSync(":memory:")
  db.exec(`CREATE TABLE meta (revision INTEGER NOT NULL);
    CREATE TABLE sites (id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE clients (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, site TEXT REFERENCES sites(id), email TEXT NOT NULL,
      body TEXT NOT NULL, UNIQUE(site,email));
    CREATE TABLE catalogue (id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE);
    CREATE TABLE listings (site TEXT REFERENCES sites(id), product TEXT REFERENCES catalogue(id),
      body TEXT NOT NULL, PRIMARY KEY(site,product));
    CREATE TABLE groups_log (id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE events (revision INTEGER PRIMARY KEY, body TEXT NOT NULL);
    INSERT INTO meta VALUES (-1);`)
  const putProduct=db.prepare("INSERT INTO catalogue VALUES (?,?)")
  for(const p of products)putProduct.run(p.id,p.sku)
  const putSite=db.prepare("INSERT INTO sites VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body")
  const putCustomer=db.prepare("INSERT INTO clients VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING")
  const putListing=db.prepare("INSERT INTO listings VALUES (?,?,?) ON CONFLICT(site,product) DO UPDATE SET body=excluded.body")
  const putLink=db.prepare("INSERT INTO groups_log VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body")
  const putEvent=db.prepare("INSERT INTO events VALUES (?,?)")
  const revision=()=>db.prepare("SELECT revision FROM meta").get().revision

  function save(work,expected){
    check(expected===revision()&&work.revision===expected+1,"stale")
    db.exec("BEGIN")
    try{
      const event=work.events[0]
      const sites=event?[work.branches[event.branch]]:Object.values(work.branches)
      for(const b of sites){
        const {clients,stock,...site}=b
        putSite.run(b.id,JSON.stringify(site))
        for(const c of Object.values(clients))putCustomer.run(c.id,c.number,b.id,c.email,JSON.stringify(c))
        for(const [id,row] of Object.entries(stock))putListing.run(b.id,id,JSON.stringify(row))
      }
      for(const group of work.links)putLink.run(group.id,JSON.stringify(group))
      if(event)putEvent.run(event.revision,JSON.stringify(event))
      db.prepare("UPDATE meta SET revision=?").run(work.revision)
      db.exec("COMMIT")
    }catch(e){db.exec("ROLLBACK");throw e}
  }
  function read(){
    const branches={}
    for(const row of db.prepare("SELECT * FROM sites ORDER BY rowid").all())
      branches[row.id]={...JSON.parse(row.body),clients:{},stock:{}}
    for(const row of db.prepare("SELECT * FROM clients").all())
      branches[row.site].clients[row.email]=JSON.parse(row.body)
    for(const row of db.prepare("SELECT * FROM listings").all())
      branches[row.site].stock[row.product]=JSON.parse(row.body)
    const links=db.prepare("SELECT body FROM groups_log ORDER BY rowid").all().map(row=>JSON.parse(row.body))
    const events=db.prepare("SELECT body FROM events ORDER BY revision DESC").all().map(row=>JSON.parse(row.body))
    return {branches,events,links,revision:revision()}
  }
  save(createWorkspace(),-1)
  return {read,save}
}
