// Exercise only the isolated SEN test fixture. Re-running reopens the same sample.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
if (process.argv[2] !== "--local") throw Error("Start the --local --usd-office fixture first");
const dir = process.argv[3] && resolve(process.argv[3]);
if (dir) await mkdir(dir, { recursive: true });
const base = "http://usd.localhost:46330/admin/waqia-usd/",
  home = "http://usd.localhost:46331/";
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-proxy-server", "--host-resolver-rules=MAP usd.localhost 127.0.0.1"],
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 1480, height: 970 },
    locale: "en-US",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(55000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 140)));
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().includes("/admin/waqia-usd/"))
      console.log(res.status(), new URL(res.url()).pathname);
  });
  const shot = async (name) => {
    if (!dir) return;
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll("main img")].map((i) => i.decode()));
    });
    await page.screenshot({ path: resolve(dir, name + ".png"), fullPage: true, caret: "initial" });
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const main = page.locator("main");
  const field = (name) => main.locator('[name="' + name + '"]');
  const login = async () => {
    await page.goto(home);
    assert.match(await main.innerText(), /SEN · LOCAL PREVIEW/);
    await button("Open SEN Admin").click();
    await page.waitForURL(base + "customers");
    await page.getByRole("heading", { name: "Waqia USD", exact: true }).first().waitFor();
    await link("USD Customers").first().waitFor();
    await link("Create USD Quotation").first().waitFor();
  };
  await login();
  console.log("PASS signed-in central admin menu");
  await button("Save customer").waitFor();
  if (!(await main.innerText()).includes("Sample Customer")) {
    await field("company").fill("Sample Customer");
    await field("name").fill("Purchasing Team");
    await field("country").selectOption("AE");
    await field("email").fill("purchasing@example.test");
    await button("Save customer").click();
    await page.waitForURL(base + "customers?saved=*");
  }
  await page.goto(base + "customers");
  await main.locator("span").filter({ hasText: "United Arab Emirates" }).first().waitFor();
  assert.equal(await main.getByText("District", { exact: true }).count(), 0);
  await shot("USD-Customers");
  const importPage = await ctx.newPage();
  await importPage.goto(base + "customers");
  await importPage.getByRole("link", { name: "Import from SEN" }).click();
  await importPage.getByRole("link", { name: "Add to Waqia USD", exact: true }).first().click();
  await importPage.getByRole("button", { name: "Import to USD" }).waitFor();
  assert.equal(await importPage.locator('input[name="email"]').inputValue(), "han.wei@example.test");
  await importPage.close();
  console.log("PASS explicit SEN import preview without copying a customer");
  console.log("PASS UAE customer persisted in separate register");
  const existing = main.locator("a").filter({ hasText: "WQ-USD-" });
  const existingHref = (await existing.count()) ? await existing.first().getAttribute("href") : null;
  {
    await main.getByRole("link", { name: "Create quotation →", exact: true }).first().click();
    await page.waitForURL(base + "quotations?customer=*");
    await button("Add SEN-WC-2402").click();
    await button("Add SEN-INTEL-XL710-QDA2").click();
    const qty = page.getByLabel("Quantity for SEN-WC-2402");
    await qty.fill("2");
    await main.getByText("US$182.00", { exact: true }).waitFor();
    await qty.fill("1");
    await main.getByText("US$140.00", { exact: true }).waitFor();
    await shot("Create-USD-Quotation");
    if (existingHref) await page.goto(new URL(existingHref, base).href);
    else await button("Save draft & preview").click();
  }
  await page.waitForURL(base + "quotations?id=*");
  await page.reload();
  await main.getByText("US$140.00", { exact: true }).waitFor();
  const body = await main.innerText();
  for (const value of [
    "Shenzhen Waqia Trading Limited",
    "SEN-WC-2402",
    "SEN-INTEL-XL710-QDA2",
    "US$42.00",
    "US$98.00",
    "US$140.00",
    "United Arab Emirates",
  ])
    assert.ok(body.includes(value), value);
  assert.doesNotMatch(body, /\b(BDT|CNY|RMB)\b/);
  console.log("PASS snapshot after reload", page.url());
  await shot("USD-Draft");
  const pdf = new URL(await link("Download PDF ↓").getAttribute("href"), base).href;
  const [file, res] = await Promise.all([
    page.waitForEvent("download"),
    page.waitForResponse((r) => r.url() === pdf),
    link("Download PDF ↓").click(),
  ]);
  assert.equal(res.status(), 200);
  assert.match(res.headers()["content-type"], /application\/pdf/);
  assert.match(res.headers()["cache-control"], /no-store/);
  const bytes = await readFile(await file.path());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  if (dir) await writeFile(resolve(dir, "Waqia-USD-Quotation-Draft.pdf"), bytes);
  console.log("PASS ERP PDF bytes", bytes.length);
  const anon = await browser.newContext();
  const outsider = await anon.newPage();
  const [blocked] = await Promise.all([
    outsider.waitForResponse((r) => r.url() === pdf),
    outsider.goto(pdf).catch(() => null),
  ]);
  assert.ok([302, 303, 307, 401, 403, 404].includes(blocked.status()));
  const csrf = await page.evaluate(
    async (url) =>
      (await fetch(url, { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" })).status,
    base + "update",
  );
  assert.equal(csrf, 403);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const pageUrl of [page.url(), base + "customers", base + "quotations"]) {
    await page.goto(pageUrl);
    await main.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), pageUrl);
  }
  assert.deepEqual(errors, []);
  console.log("PASS private PDF, invalid content-type rejection and all three mobile layouts");
} catch (err) {
  console.log(String(err).split("Call log:")[0].slice(0, 350));
  process.exitCode = 1;
} finally {
  await browser.close();
}
