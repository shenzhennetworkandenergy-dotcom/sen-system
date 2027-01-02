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
      window.scrollTo({ top: 0, behavior: "instant" });
      document.activeElement?.blur();
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll("main img")].map((i) => i.decode()));
    });
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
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
  const editor = new URL("/admin/website/waqia-company", base).href;
  await page.goto(editor);
  const managers = page.getByLabel("Manager Sales", { exact: true });
  await managers.selectOption({ label: "Alex Morgan (Sample)" });
  await page.locator("input[type=file]:enabled").waitFor();
  const sample = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 500;
    canvas.height = 130;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#283f86";
    ctx.font = "italic bold 74px Georgia";
    ctx.fillText("SAMPLE", 50, 90);
    ctx.strokeStyle = "#283f86";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(24, 115);
    ctx.quadraticCurveTo(250, 88, 430, 111);
    ctx.stroke();
    return canvas.toDataURL().split(",")[1];
  });
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: Buffer.from(sample, "base64") });
  await main.getByText("Unsaved signature change", { exact: true }).waitFor();
  await button("Save Waqia settings").click();
  await main.getByText(/Saved\. The contact/).waitFor();
  await shot("Waqia-Company");
  await managers.selectOption({ label: "Second Manager (Sample)" });
  await main.getByText("No signature on file", { exact: true }).waitFor();
  await page.getByLabel("Paste signature").evaluate(async (node, src) => {
    const file = new File([Uint8Array.from(atob(src), (b) => b.charCodeAt(0))], "paste.png", {
      type: "image/png",
    });
    const data = new DataTransfer();
    data.items.add(file);
    node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, sample);
  await page.getByAltText("Signature preview").waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  console.log("PASS paste preview on second employee");
  await managers.selectOption({ label: "Alex Morgan (Sample)" });
  await page.getByAltText("Signature preview").waitFor();
  console.log("PASS signature is bound to the selected employee");
  await page.goto(base + "customers");
  await button("Save customer").waitFor();
  if (!(await main.innerText()).includes("Sample Customer")) {
    await field("company").fill("Sample Customer");
    await field("name").fill("Purchasing Team");
    await field("country").selectOption("AE");
    await field("address").fill("Dubai");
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
  for (const width of [390, 1480]) {
    await page.setViewportSize({ width, height: 970 });
    await page.goto(base + "quotations");
    const add = main.locator('button[aria-label^="Add "]');
    await add.first().waitFor();
    const names = await add.evaluateAll((buttons) =>
      buttons.map((b) => b.parentElement.parentElement.querySelector("b").textContent),
    );
    assert.ok(names.length > 100);
    assert.deepEqual(
      names,
      [...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })),
    );
    await page.getByLabel("Find products").fill("LAB-");
    assert.equal(await add.count(), 100);
    await page.getByLabel("Find products").fill("");
    assert.equal(await add.count(), names.length);
    const dollars = (n) => "US$" + n.toFixed(2);
    let sum = 0;
    for (const i of [0, Math.floor(names.length / 2), names.length - 3]) {
      const btn = add.nth(i);
      const sku = (await btn.getAttribute("aria-label")).slice(4);
      const price =
        sku === "SEN-WC-2402" ? 42 : sku === "SEN-INTEL-XL710-QDA2" ? 98 : Number(sku.slice(4)) + 29;
      await btn.click();
      const input = page.getByLabel("Quantity for " + sku);
      await input.fill("2");
      const row = await input.locator("../..").innerText();
      assert.ok(row.includes(dollars(price)) && row.includes(dollars(price * 2)), row);
      sum += price * 2;
    }
    await field("freight").fill("5.50");
    assert.ok((await main.innerText()).includes(dollars(sum + 5.5)));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    console.log("PASS", width, names.length, "products · first, middle, last · quantity and freight");
  }
  await page.goto(base + "customers");
  const existing = main.locator("a").filter({ hasText: "WQ-USD-000001" });
  const existingHref = (await existing.count()) ? await existing.first().getAttribute("href") : null;
  {
    await page.goto(base + "quotations");
    const dropdown = page.getByLabel("USD customer", { exact: true });
    await page.getByLabel("Find a USD customer").fill("Purchasing Team");
    await dropdown.selectOption({ index: 1 });
    assert.match(await dropdown.locator("option:checked").innerText(), /Sample Customer/);
    await page.getByLabel("Find a USD customer").clear();
    await dropdown.selectOption({
      value: await dropdown
        .locator("option")
        .filter({ hasText: "Sample Customer" })
        .first()
        .getAttribute("value"),
    });
    await button("Add SEN-WC-2402").click();
    await button("Add SEN-INTEL-XL710-QDA2").click();
    const qty = page.getByLabel("Quantity for SEN-WC-2402");
    await qty.fill("2");
    await main.getByText("US$182.00", { exact: true }).waitFor();
    await qty.fill("1");
    await main.getByText("US$140.00", { exact: true }).waitFor();
    const valid = new Date((await field("expiry").getAttribute("min")) + "T00:00:00Z");
    valid.setUTCDate(valid.getUTCDate() + 14);
    await field("expiry").fill(valid.toISOString().slice(0, 10));
    for (const [key, value] of Object.entries({
      route: "Shenzhen to Dubai",
      transport: "Transport to be confirmed with the buyer.",
      packing: "Packing requirements to be agreed.",
      payment: "Payment in USD. Method and schedule to be agreed in writing.",
      dispatch: "Dispatch date subject to stock and order confirmation.",
      exclusions: "Freight, import duties and local taxes are excluded.",
    }))
      await field(key).fill(value);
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
