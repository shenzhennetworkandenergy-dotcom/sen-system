import assert from "node:assert/strict";
import test from "node:test";
import { rankUsers, userSuggestion, type DirectoryUser } from "../lib/customers/user-search.ts";

function user(id: string, name: string): DirectoryUser {
  return {
    id, full_name: name, company_name: null, role: "customer", status: "active",
    email: null, phone: null, alternate_phone: null, address_line: null, city: null, region: null,
    postal_code: null, country: null, created_at: "", updated_at: "", billing: null,
  };
}

const company = user("company", "Mr. Arifullah");
company.email = "office@example.test";
company.billing = {
  main: { ...company, company_name: "Bluewave Networks", alternate_phone: "+880 1700-000412", city: "Dhaka" },
  personal: { ...company, full_name: "Karim Hasan", email: "personal@example.test" },
};
const users = [company, user("3", "Sharif"), user("2", "Arif Bari"), user("1", "Arif Ahmed"), user("4", "Arfi")];

test("names match across company and contact with prefix matches and alphabetical ties first", () => {
  assert.deepEqual(rankUsers(users, " ArIF ").map(u => u.id), ["1", "2", "company", "3", "4"]);
  assert.deepEqual(rankUsers(users, "bluewave arif dhaka"), [company]);
  assert.deepEqual(rankUsers(users, "Hasan"), [company]);
  assert.deepEqual(rankUsers(users, "personal@"), [company]);
  assert.equal(rankUsers(users, "personalz@").length, 0);
});

test("formatted phone numbers and Bangla digits match, misspelled numbers do not", () => {
  for (const text of ["০১৭০০০০০৪১২", "01700 000412", "+880-1700-000412"]) {
    assert.deepEqual(rankUsers(users, text), [company]);
  }
  assert.deepEqual(rankUsers(users, "01700000413"), []);
});

test("a user outside the first hundred is searchable without disclosing full billing data", () => {
  const rows = [...Array.from({ length: 110 }, (_, i) => user(String(i), "Example")), company];
  assert.deepEqual(rankUsers(rows, "Bluewave"), [company]);
  assert.deepEqual(userSuggestion(company), {
    id: "company", title: "Bluewave Networks", contact: "Mr. Arifullah", personal: "Karim Hasan",
    email: "office@example.test", phone: null, role: "customer", status: "active",
  });
});
