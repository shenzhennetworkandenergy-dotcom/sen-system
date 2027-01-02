// Run against a fresh --local --commerce fixture only. Use the real browser's form origin policy.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

if (process.argv[2] !== "--local") throw Error("Requires --local");
const admin = "http://sen.localhost:46300",
  demo = "http://sen.localhost:46301";
const desk = "/admin/branch-customers/commerce",
  update = "/admin/branch-customers/update";
const artifacts = process.argv[3] && resolve(process.argv[3]);
if (artifacts) await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1420, height: 960 } });
  page.setDefaultTimeout(45000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const go = (path) => page.goto(admin + path);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const pdf = async (name) => {
    if (artifacts)
      await page.pdf({
        path: resolve(artifacts, name + ".pdf"),
        format: "A4",
        printBackground: true,
        preferCSSPageSize: true,
      });
  };
  const submit = async (label, confirm = false) => {
    const response = page.waitForResponse(
      (r) => r.url() === admin + desk + "/update" && r.request().method() === "POST",
    );
    const loaded = page.waitForEvent("load");
    await button(label).click();
    if (confirm) await button("Yes, continue").click();
    assert.equal((await response).status(), 200, label);
    await loaded;
  };
  await page.goto(demo);
  await page.getByText("SEN · LOCAL PREVIEW", { exact: true }).waitFor();
  await button("Open SEN Admin").click();
  await page.waitForURL(admin + "/admin/branch-customers");
  await link("RMB documents").waitFor();
  await go("/admin/users");
  const href = await page.locator('a[href*="new=1&sen="]').first().getAttribute("href");
  assert.ok(href.startsWith("/admin/branch-customers?new=1&sen="));
  await go(href);
  assert.equal(await page.locator("[name=email]").inputValue(), "han.wei@example.test");
  await page.locator("select[name=category]").selectOption({ label: "Networking" });
  const linked = page.waitForResponse((r) => r.url() === admin + update);
  await button("Link to Shenzhen").click();
  const posted = await linked;
  assert.equal(posted.status(), 303);
  assert.equal(await posted.request().headerValue("origin"), admin);
  await page.getByText("Customer added to Shenzhen.", { exact: true }).waitFor();
  const id = new URL(page.url()).searchParams.get("id");
  assert.ok(id);
  await go(href);
  await page.waitForURL(admin + "/admin/branch-customers?id=" + id);
  await link("View linked SEN account →").waitFor();
  assert.equal(await button("Link to Shenzhen").count(), 0);
  console.log("Linked once in Chrome and reopened same customer");
  await go(desk + "?settings=1");
  await page.locator("[name=name]").fill("Shenzhen Waqia · DEMO");
  await page.locator("[name=address]").fill("Shenzhen, Guangdong, China · Local sample");
  await page.locator("[name=bank]").fill("Demo account · CNY\nSample only. Do not remit funds.");
  await submit("Save Shenzhen details");
  const source = "/admin/quotations/01111111-1111-4111-8111-111111111111";
  await go(source);
  // Wait for the BDT page to finish measuring and paginating before using its toolbar.
  await page
    .getByText(/Page 1 of [2-9]/)
    .first()
    .waitFor();
  await link("Copy to Shenzhen RMB Quotation").click();
  await page.waitForURL(admin + desk + "?copy=" + source.split("/").at(-1));
  await button("Save draft").waitFor();
  assert.equal(await page.getByRole("spinbutton", { name: /Quantity/ }).count(), 65);
  await page.locator("textarea[name=payment]").fill("50% advance. Balance payable in cash on delivery.");
  await page.locator("textarea[name=delivery]").fill("Four weeks.");
  await submit("Save draft");
  await link("Edit draft").click();
  await page.getByLabel("Discount (CNY)").fill("100.50");
  await submit("Save draft");
  const quoteUrl = page.url();
  await submit("Issue quotation", true);
  const check = async () => {
    const body = await page.locator("article").innerText();
    assert.match(body, /13,110 units/);
    assert.match(body, /¥4,760,369.50/);
    assert.doesNotMatch(body, /BDT|৳/);
    assert.equal(new Set(body.match(/LAB-\d{3}/g)).size, 65);
  };
  await check();
  await pdf("RMB-Quotation-65");
  await submit("Record acceptance", true);
  await submit("Convert to Sale", true);
  await check();
  await submit("Record delivery", true);
  await check();
  await pdf("RMB-Invoice-65");
  await page.goto(quoteUrl);
  assert.equal(await button("Convert to Sale").count(), 0);
  await go(source);
  assert.match(await page.locator("body").innerText(), /BDT/);
  console.log("65 item copy, draft, issue, accept, convert and delivery passed");
  await go("/admin");
  await page.locator('a[href$="commerce?new=sale"]').first().click();
  await page
    .locator("select")
    .filter({ hasText: "Futian Link" })
    .selectOption("main:" + id);
  const find = page.getByRole("searchbox", { name: "Find a product" });
  for (const [sku, quantity, index] of [
    ["LAB-001", "5", 1],
    ["LAB-003", "3", 2],
  ]) {
    await find.fill(sku);
    await page.getByRole("button", { name: new RegExp(sku) }).click();
    await page.getByLabel("Quantity " + index, { exact: true }).fill(quantity);
  }
  await find.fill("LAB-004");
  assert.match(await page.locator("body").innerText(), /150 on hand · 0 reserved · 150 free/);
  await page.locator("textarea[name=payment]").fill("Cash on delivery");
  await page.locator("textarea[name=delivery]").fill("Collection from Shenzhen warehouse");
  if (artifacts) await page.screenshot({ path: resolve(artifacts, "sale-editor.png"), fullPage: true });
  await submit("Save draft");
  await submit("Confirm sale", true);
  assert.match(await page.locator("article").innerText(), /¥2,099.50/);
  await pdf("RMB-direct-sale");
  await go(desk);
  assert.equal(await page.locator("tbody tr").count(), 3);
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log("Direct sale, invoice and document register passed");
} finally {
  await browser.close();
}
