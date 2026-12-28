import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";

import {addressAllowed,productionPortal,requireProductionMail,storeOrigin,catalogHost} from "../../lib/waqia/runtime.mjs";
import {productionDirectory} from "../../lib/customers/shenzhen-db.mjs";
import {withinLimit,hasAccount} from "../../lib/waqia/connected.mjs";
import {newWorkspace} from "./provision.mjs";

test("explicit production mode, separate secrets and live origin",()=>{
  const secret=()=>randomBytes(32).toString("hex");
  const prod={NODE_ENV:"production",SEN_WAQIA_CONNECTED:"portal-v1",SEN_SHENZHEN_CUSTOMERS:"central-admin",
    SEN_WAQIA_CATALOG_KEY:secret(),SEN_CUSTOMER_EMAIL_CODE_KEY:secret(),SEN_CUSTOMER_PIN_KEY:secret(),
    SEN_CUSTOMER_EMAIL_FROM:"local@offline.demo",SEN_CUSTOMER_EMAIL_SMTP_PORT:"465",
    SEN_CUSTOMER_EMAIL_SMTP_HOST:"localhost",SEN_CUSTOMER_EMAIL_SMTP_USER:"fixture",SEN_CUSTOMER_EMAIL_SMTP_PASSWORD:secret()};
  assert.equal(productionPortal({}),false);
  assert.equal(productionPortal({...prod,SEN_SHENZHEN_TEST_DIR:"legacy"}),false);
  assert.equal(productionPortal({...prod,SEN_WAQIA_CATALOG_KEY:""}),false);
  assert.equal(storeOrigin(prod),"https://shenzhenwaqia.sen.com.bd");
  assert.equal(catalogHost(prod),"127.0.0.1:13101");
  assert.doesNotThrow(()=>requireProductionMail(prod));
  for(const bad of [{SEN_CUSTOMER_PIN_KEY:prod.SEN_CUSTOMER_EMAIL_CODE_KEY},{NODE_TLS_REJECT_UNAUTHORIZED:"0"},
    {SEN_CUSTOMER_EMAIL_SMTP_PORT:"25"},{SUPABASE_SECRET_KEY:secret()}]) assert.throws(()=>requireProductionMail({...prod,...bad}));
  assert(addressAllowed("local+test@offline.demo",true));
  assert(!addressAllowed("local+test@offline.demo",false));
  assert(!addressAllowed("buyer@example.test",true));
  assert(!addressAllowed("local@offline.demo\r\n",true));
  assert.throws(()=>hasAccount(productionDirectory,"a@example.test"),/existing register/);
});
test("mail limits persist across transactions and expire",()=>{
  const d=newWorkspace();
  for(let i=0;i<5;i++)assert(withinLimit(d,"mail",5,100));
  assert(!withinLimit(d,"mail",5,101));
  assert(withinLimit(d,"other",5,102));
  assert(withinLimit(d,"mail",5,300100));
});
