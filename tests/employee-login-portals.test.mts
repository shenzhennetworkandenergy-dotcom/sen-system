import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as portals from "../lib/auth/portals.ts";
import { dashboardPathForRole, type AccountRole } from "../lib/constants/routes.ts";

const source = readFileSync(new URL("../app/login/customer-email-actions.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function harness(role: AccountRole | null, brand = false, assigned = false) {
  const bound: string[] = [];
  const logged: string[] = [];
  let signedOut = false;
  const auth = {
    signInWithPassword: async () => ({ data: { session: {}, user: { id: "test" } } }),
    signOut: async () => { signedOut = true; },
  };
  const imports: Record<string, unknown> = {
    "@/lib/attara/access": { brandRequest: async () => brand, hasPanelLogin: async () => assigned },
    "next/headers": { headers: async () => ({}), cookies: async () => ({ set() {} }) },
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect: (url: string) => { throw new Error("redirect " + url); } },
    "@/lib/auth/customer-email-code": { normalizeSignInEmail: (value: string) => value },
    "@/lib/chatbot/security": { rateLimit: () => true, clientIpHash: () => "test" },
    "@/lib/auth/portals": portals,
    "@/lib/constants/routes": { dashboardPathForRole },
    "@/lib/auth/portal-session": {
      createLoginClient: () => ({ auth }),
      accountForLogin: async () => role && { id: "test", role },
      establishPortalSession: async (_auth: unknown, _session: unknown, _account: unknown, portal: string) => {
        bound.push(portal);
        return true;
      },
    },
    "@/lib/audit/log": { writeAuditLog: async (event: { actorRole: string }) => logged.push(event.actorRole) },
    "@/lib/whatsapp/cart-link": { orderIdFromPath: () => null },
    "@/lib/orders/eps-product-checkout": { safeEpsProductResume: () => null },
    "@/lib/supabase/admin": { createSupabaseAdminClient: () => ({ rpc: async () => ({ data: role }) }) },
  };
  const actions = {} as {
    startEmailSignIn(prev: object, form: FormData): Promise<{ step: string; staffRole: AccountRole | "attara" }>;
    signInStaffFromEmail(email: string, next: string | null, prev: string, form: FormData): Promise<string>;
  };
  vm.runInNewContext(outputText, { exports: actions, require: (name: string) => imports[name] ?? {} });
  const form = new FormData();
  const email = "test@example.test";
  form.set("email", email);
  return {
    lookup(customer = false) {
      if (customer) form.set("customer", "yes");
      return actions.startEmailSignIn({}, form);
    },
    login(portal: string | null, next: string | null = null) {
      if (portal !== null) form.set("portal", portal);
      form.set("password", "test");
      return actions.signInStaffFromEmail(email, next, "", form);
    },
    bound, logged, signedOut: () => signedOut,
  };
}

test("email lookup shows the allowed staff choices before any password is submitted", async () => {
  for (const role of ["admin", "employee"] as const) {
    const flow = harness(role);
    const state = await flow.lookup();
    assert.equal(state.step, "password");
    assert.equal(state.staffRole, role);
    assert.deepEqual(portals.accountPortals(state.staffRole),
      role === "admin" ? ["admin", "employee", "customer"] : ["employee", "customer"]);
    assert.deepEqual(flow.bound, []);
  }
});

test("the selected portal determines the session, audit role and landing page", async () => {
  for (const role of ["admin", "employee"] as const) {
    for (const portal of portals.accountPortals(role)) {
      const flow = harness(role);
      const destination = { admin: "/admin", employee: "/employee", customer: "/account" }[portal];
      await assert.rejects(flow.login(portal), { message: "redirect " + destination });
      assert.deepEqual(flow.bound, [portal]);
      assert.deepEqual(flow.logged, [portal]);
    }
  }
  await assert.rejects(harness("employee").login("customer", "/cart"), { message: "redirect /cart" });
  await assert.rejects(harness("admin").login("employee", "/cart"), { message: "redirect /employee" });
});

test("unauthorized, inactive or missing choices do not establish a staff session", async () => {
  for (const [role, portal] of [["employee", "admin"], ["customer", "customer"], [null, "employee"],
    ["admin", "other"], ["admin", null]] as const) {
    const flow = harness(role);
    assert.match(await flow.login(portal), /Unable to sign in/);
    assert.equal(flow.signedOut(), true);
    assert.deepEqual(flow.bound, []);
    assert.deepEqual(flow.logged, []);
  }
});

test("Al Attara selects the panel password form only for a granted login, without binding a staff portal", async () => {
  for (const role of ["employee", "admin", null] as const) {
    const flow = harness(role, true, true);
    const state = await flow.lookup();
    assert.equal(state.step, "password");
    assert.equal(state.staffRole, "attara");
    assert.deepEqual(flow.bound, []);
    if (role) assert.equal((await flow.lookup(true)).staffRole, "customer");
  }
  assert.equal((await harness("employee", false, true).lookup()).staffRole, "employee");
});

test("Al Attara shoppers cannot select an ERP portal, even with a crafted password form", async () => {
  for (const role of ["employee", "admin"] as const) {
    const flow = harness(role, true);
    assert.equal((await flow.lookup()).staffRole, "customer");
    for (const portal of ["employee", "admin", "attara"]) {
      assert.match(await flow.login(portal), /Unable to sign in/);
    }
    assert.deepEqual(flow.bound, []);
    await assert.rejects(flow.login("customer", "/cart"), { message: "redirect /cart" });
    assert.deepEqual(flow.bound, ["customer"]);
  }
});
