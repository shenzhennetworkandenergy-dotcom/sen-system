import test from "node:test";
import assert from "node:assert/strict";
import { billingAddress, billingChoice, billingContact, billingFields, billingInputName, billingTitle, readBillingIdentity } from "../lib/customers/billing.ts";
import { normalizeCustomerEdit } from "../lib/customers/edit.ts";
import { filterCustomerOptions } from "../lib/customers/search.ts";
import { buildManualSaleRpcArguments, buildQuotationSaleRpcArguments, parseDraftSaleInput } from "../lib/sales/create-draft-input.ts";

const formFor = (personal = false) => {
  const form = new FormData();
  for (const key of billingFields(personal)) form.set(billingInputName(key, personal), "");
  form.set(billingInputName("full_name", personal), personal ? "Mina A." : "Mina Akter");
  if (!personal) form.set("company_name", "  Sample Ltd  ");
  return form;
};
test("company always leads, blank company makes an individual, no duplicate person", () => {
  const identity = readBillingIdentity(formFor(), false);
  assert.equal(billingTitle(identity), "Sample Ltd");
  assert.equal(billingContact(identity), "Mina Akter");
  assert.equal(billingContact({ ...identity, full_name: "sample ltd" }), null);
  assert.equal(billingContact({ ...identity, full_name: null }), null);
  const phone = "01700000000";
  assert.equal(normalizeCustomerEdit({ ...identity, phone, customer_type: "individual" }).customer_type, "company");
  assert.equal(normalizeCustomerEdit({ ...identity, phone, company_name: "  ", customer_type: "company" }).customer_type, "individual");
  assert.equal(billingTitle({ ...identity, company_name: "  " }), "Mina Akter");
});
test("personal purchases use an independent contact under the existing ID", () => {
  const main = readBillingIdentity(formFor(), false);
  const personal = readBillingIdentity(formFor(true), true);
  const billing = { main, personal, revision: 0 };
  assert.deepEqual(billingChoice(billing), { company: "Sample Ltd", personal: "Mina A." });
  assert.equal(billingChoice({ ...billing, personal: null }), undefined);
  assert.equal(personal.company_name, null);
  assert.equal(billingContact(personal), null);
  const records = [{ id:"a", ...main, billing }];
  assert.deepEqual(filterCustomerOptions(records, "Mina A."), records);
});
test("invalid billing contacts cannot be saved", () => {
  const f = formFor();
  f.set("billing_email","missing-at");
  assert.throws(() => readBillingIdentity(f,false), /valid billing email/);
  f.set("billing_email","");
  f.set("company_name"," ");
  f.set("full_name"," ");
  assert.throws(() => readBillingIdentity(f,false), /full name/);
  f.set("company_name","A".repeat(201));
  assert.throws(() => readBillingIdentity(f,false), /Invalid company/);
  const p = formFor(true);
  p.set("personal_full_name"," ");
  assert.throws(() => readBillingIdentity(p,true), /personal billing name/);
});
test("a saved document keeps its own address, independent of new defaults", () => {
  const identity = readBillingIdentity(formFor(),false);
  const old = {address_line_1: "Old road"};
  assert.equal(billingAddress({...identity, address:old, address_line:"New road"}, {}),old);
  assert.equal(billingAddress({...identity,address_line:"New road"}, old).address_line_1,"New road");
  assert.equal(billingAddress(identity, old),old);
});
test("only a selected personal sale adds the transaction flag, never a profile ID from the option", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const f = new FormData();
  for (const key of ["address_id","warehouse_id","customer_id"]) f.set(key,id);
  f.set("items",JSON.stringify([{ product_id:id, warehouse_id:id, quantity:1, unit_price:12 }]));
  const parse = () => parseDraftSaleInput(f,{mode:"manual"});
  assert.equal("requested_personal_billing" in buildManualSaleRpcArguments(id,parse()),false);
  f.set("billing_identity","personal");
  assert.equal(buildManualSaleRpcArguments(id,parse()).requested_personal_billing,true);
  assert.equal(buildQuotationSaleRpcArguments(id,id,parse()).requested_personal_billing,true);
  f.set("billing_address_id",id);
  assert.throws(parse,/personal billing address/);
  f.set("billing_identity", id);
  assert.throws(parse,/billing identity/);
});
