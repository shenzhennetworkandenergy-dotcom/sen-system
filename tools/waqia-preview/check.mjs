// Run only against the explicitly started, loopback-only preview.
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:46200";
const jar = new Map();

async function visit(path, body) {
  const response = await fetch(origin + path, {
    method: body ? "POST" : "GET", redirect: "manual", body,
    headers: { origin, cookie: [...jar].map(([k,v]) => k + "=" + v).join("; ") },
  });
  for (const h of response.headers.getSetCookie()) {
    const [k,v] = h.split(";")[0].split("=");
    if (v) jar.set(k,v);
    else jar.delete(k);
  }
  assert(response.status < 400, path + " HTTP " + response.status);
  const html = (await response.text()).split("<script>")[0];
  return { html, to: response.headers.get("location") };
}

// Keep the server-generated action descriptors instead of hard-coding action IDs.
async function submit(page, values) {
  const markup = page.html.match(/<form [^]*?<\/form>/)?.[0];
  assert(markup, "Missing sign-in form");
  const data = new FormData();
  for (const [,key,value] of markup.matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?/g))
    data.append(key,(value || "").replaceAll("&quot;",'"').replaceAll("&amp;","&"));
  for (const [k,v] of Object.entries(values)) data.set(k,v);
  return visit("/login?lang=zh",data);
}

const zh = (await visit("/")).html;
assert(zh.includes('lang="zh-CN"') && zh.includes("全球贸易与"));
assert.equal(zh.match(/data-planet/g)?.length,9);
assert((await visit("/?lang=en")).html.includes("Global Trade &amp;"));
assert((await visit("/")).html.includes("全球贸易与"));
for (const lang of ["zh","en"]) {
  for (const page of ["","login","about","businesses","products","products/p0","solutions","global-network","contact","news","responsibility","quote"]) {
    const {html} = await visit("/" + page + "?lang=" + lang);
    assert(!/[\u0980-\u09ff]|lang=bn|BDT/.test(html), "Wrong locale " + page);
    assert(html.includes("waqia-logo.webp"), page);
    for (const [,src] of html.matchAll(/<img [^>]*?src="(\/[^"]+)"/g)) {
      const asset = await fetch(origin + src,{method:"HEAD"});
      assert(asset.ok && asset.headers.get("content-type")?.startsWith("image/"),src);
    }
  }
}
assert((await visit("/products?q=NET-001&lang=en")).html.includes("CNY 280.00"));
assert((await visit("/account")).to?.startsWith("/login"));
const login = () => visit("/login?lang=zh");
const email = "check" + Date.now() + "@example.test";
const first = await submit(await login(), { email });
assert(first.html.includes("setup-pin"));
const pin = JSON.parse((await visit("/inbox", JSON.stringify({email}))).html);
assert(/^\d{4}$/.test(pin));
assert.equal((await submit(first,{code:pin})).to,"/account");
assert((await visit("/account")).html.includes(email));
assert.equal((await visit("/admin")).to,"/account?lang=zh");
await visit("/logout");
assert((await visit("/profile")).to?.startsWith("/login"));
const again = await submit(await login(),{email});
assert(again.html.includes("customer-pin"));
assert.equal((await submit(again,{email,pin})).to,"/account");
await visit("/logout");
for (const role of ["admin","employee"]) {
  const staff = await submit(await login(),{ email: role + "@example.test" });
  assert(staff.html.includes("staff-password"));
  assert.equal((await submit(staff,{password:"WaqiaDemo!",portal:role})).to, "/" + role);
  assert((await visit("/" + role)).html.includes(role + "@example.test"));
  await visit("/logout");
}
console.log("Local Waqia preview passed: both languages, 9 categories, assets, RMB search, buyer setup, return, staff, scoped dashboards and logout.");
