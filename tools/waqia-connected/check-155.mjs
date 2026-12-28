// Standalone SQL rehearsal. No network, existing volumes, real credentials or database URLs.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
const source = name => readFileSync(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8");
const parent = source("202612130004_order_courier_tracking.sql").match(/create table public\.order_courier_deliveries[\s\S]*?\);/i)?.[0];
const sql = source("202612270002_steadfast_tracking_cache.sql");
assert(parent && /order_id uuid primary key/i.test(parent));
const docker = (args, input) => execFileSync("docker", args, {input, encoding:"utf8", stdio:["pipe","pipe","pipe"],timeout:45000}).trim();
const name = "sen-test-155-" + randomUUID();
const id = docker(["run","--pull=never","--rm","--detach","--name",name,"--network=none","--tmpfs","/var/lib/postgresql/data:rw,size=256m","--env","POSTGRES_HOST_AUTH_METHOD=trust","postgres:17-alpine","-c","listen_addresses="]);
assert.match(id,/^[a-f0-9]{64}$/);
const query = text => docker(["exec","-i",id,"psql","-X","-U","postgres","-qAt","-v","ON_ERROR_STOP=1"],text);
try {
  docker(["exec",id,"sh","-ec",'until [ "$(cat /proc/1/comm)" = postgres ] && pg_isready -q -U postgres; do sleep 0.3; done']);
  const order=randomUUID();
  query(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.sales_orders(id uuid primary key);
    ${parent}
    INSERT INTO sales_orders VALUES ('${order}');
    INSERT INTO order_courier_deliveries(order_id,tracking_code,tracking_path,handed_off_at) VALUES ('${order}','SAMPLE01','t',now());`);
  const snapshot=()=>query("SELECT row_to_json(d) FROM order_courier_deliveries d; SELECT row_to_json(s) FROM sales_orders s;");
  const before=snapshot();
  query(sql);
  assert.equal(snapshot(),before);
  assert.equal(query("SELECT relrowsecurity FROM pg_class WHERE oid='public.steadfast_tracking_cache'::regclass"),"t");
  for (const role of ["anon","authenticated","service_role"]) {
    for(const perm of ["SELECT","INSERT","UPDATE","DELETE","TRUNCATE"]) {
      const grant = role==="service_role" && ["SELECT","INSERT","UPDATE"].includes(perm);
      assert.equal(query(`SELECT has_table_privilege('${role}','public.steadfast_tracking_cache','${perm}')`),grant?"t":"f");
    }
  }
  const put = key => query(`SET ROLE service_role;
    INSERT INTO steadfast_tracking_cache(order_id,tracking_code,checked_at,delivery_status)
    VALUES ('${key}','SAMPLE01',now(),'moving') ON CONFLICT(order_id) DO UPDATE SET delivery_status='delivered';
    SELECT delivery_status FROM steadfast_tracking_cache;`);
  assert.equal(put(order),"moving");
  assert.equal(put(order),"delivered");
  assert.throws(()=>put(randomUUID()),/foreign key/i);
  assert.throws(()=>query(sql),/already exists/i);
  assert.equal(snapshot(),before);
  assert.equal(query(`BEGIN; DELETE FROM order_courier_deliveries WHERE order_id='${order}'; SELECT count(*) FROM steadfast_tracking_cache; ROLLBACK;`),"0");
  assert.equal(snapshot(),before);
  assert.equal(query("SELECT count(*) FROM steadfast_tracking_cache"),"1");
  console.log("PASS PostgreSQL 17: exact migration, unchanged parent records, RLS, grants, upsert, FK, cascade, rollback. Replay rejected.");
} finally {
  docker(["stop","-t","3",id]);
}
