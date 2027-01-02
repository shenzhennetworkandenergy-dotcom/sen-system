import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { launchPdfBrowser } from "@/lib/pdf/chromium";
import { initial } from "@/lib/waqia/content.mjs";
import { issuer, countryName, dateLabel, dollars, type Draft } from "./office-model";

function esc(str: string) {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function renderQuotation(draft: Draft, local: boolean) {
  const [mark, font] = await Promise.all([
    readFile(join(process.cwd(), "public/waqia-usd/store/waqia-company.svg")),
    readFile(join(process.cwd(), "public/waqia/assets/manrope-latin.woff2")),
  ]);
  const c = draft.customer;
  const company = initial.contact;
  const lines = draft.items
    .map(
      (item, i) => `<tr>
    <td class="index">${String(i + 1).padStart(2, "0")}</td>
    <td><b>${esc(item.name)}</b><div class="sku">${esc(item.sku)}</div></td>
    <td>${item.quantity}</td><td>${dollars(item.cents)}</td><td><b>${dollars(item.quantity * item.cents)}</b></td>
  </tr>`,
    )
    .join("");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${draft.number} · USD Quotation</title>
  <style>
  @font-face{font-family:Manrope;src:url(data:font/woff2;base64,${font.toString("base64")}) format("woff2");font-weight:200 900}
  @page{size:A4}
  *{box-sizing:border-box}
  body{margin:0;font:10pt/1.5 Manrope,Arial,sans-serif;color:#0d203e;print-color-adjust:exact;overflow-wrap:anywhere}
  header,.recipient,.bottom,.foot{display:flex;justify-content:space-between;align-items:start;gap:6mm}
  header{align-items:center;border-bottom:.6mm solid #102e55;padding-bottom:7mm}
  img{width:56mm;display:block}
  .ref{text-align:right}h1{margin:0;font-size:23pt;letter-spacing:-.9pt;line-height:1.22}
  .ref div{margin-top:2mm;font-size:10pt;font-weight:750;color:#445b7a}
  .chip{display:inline-block;background:#e8f1ff;color:#154fb5;font-size:7.6pt;letter-spacing:.55pt;font-weight:800;padding:1mm 2.4mm;border-radius:1mm;margin-right:2mm}
  .recipient{margin:8mm 0 9mm}.recipient>div{max-width:94mm}
  h2{font-size:14pt;line-height:1.3;margin:1.7mm 0}
  .kicker,th{font-size:8pt;letter-spacing:.7pt;font-weight:800;text-transform:uppercase}
  .kicker{color:#165bbb}.muted{color:#425a77;font-size:9pt;line-height:1.6;white-space:pre-line}
  dl{margin:0;display:grid;grid-template-columns:auto auto;gap:2mm 6mm;font-size:9pt}
  dt{color:#536986}dd{margin:0;font-weight:750;text-align:right}
  table{border-collapse:collapse;width:100%;table-layout:fixed}
  thead{display:table-header-group}th{color:#fff;background:#102f55}th,td{text-align:right}
  td,th{padding:3.5mm 2.5mm;vertical-align:top}
  td{padding-top:5mm;padding-bottom:5mm;font-size:9.4pt;border-bottom:.25mm solid #ccdbe8;font-variant-numeric:tabular-nums}
  td:nth-child(2),th:nth-child(2),td:first-child,th:first-child{text-align:left}
  td:nth-child(4),td:last-child{white-space:nowrap}
  tr,.bottom,.foot,.recipient{break-inside:avoid}
  b{font-weight:750}.sku,.index{font-size:8pt;color:#526c87;font-weight:650}.sku{margin-top:1.8mm;letter-spacing:.25pt}
  .bottom{margin:6mm 0 10mm;align-items:center;background:#eef5ff;padding:4.5mm;border-right:1.3mm solid #1169e5}
  .bottom b{font-size:11pt}.bottom strong{font-size:17pt;letter-spacing:-.4pt;color:#0f4eb1}
  .note{margin-bottom:7mm}
  .foot{margin-top:10mm;border-top:.3mm solid #c8d9ea;padding-top:5mm}
  .foot .muted{font-size:8pt}.contact{text-align:right;line-height:1.85;font-size:9pt}
  .foot b{display:block;margin-bottom:1mm}.url{color:#0d59b9;font-weight:750}
  </style>
  <header><img alt="WAQIA" src="data:image/svg+xml;base64,${mark.toString("base64")}">
    <div class="ref"><h1>Quotation</h1><div><span class="chip">${local ? "SAMPLE · DRAFT" : "DRAFT"}</span>${draft.number}</div></div>
  </header>
  <section class="recipient">
    <div><div class="kicker">Prepared for</div><h2>${esc(c.company || c.name)}</h2>
    <div class="muted">${[c.company && c.name, c.address, countryName(c.country), [c.email, c.phone].filter(Boolean).join(" · ")].filter(Boolean).map(esc).join("<br>")}</div></div>
    <dl><dt>Quotation date</dt><dd>${dateLabel(draft.day)}</dd>
    ${draft.expiry ? "<dt>Valid through</dt><dd>" + dateLabel(draft.expiry) + "</dd>" : ""}
    <dt>Currency</dt><dd>USD</dd></dl>
  </section>
  <table><colgroup><col style="width:7%"><col style="width:48%"><col style="width:9%"><col style="width:18%"><col style="width:18%"></colgroup>
    <thead><tr><th>No.</th><th>Product / SKU</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
    <tbody>${lines}</tbody>
  </table>
  <section class="bottom"><b>Product subtotal · USD</b><strong>${dollars(draft.total)}</strong></section>
  ${draft.note ? '<div class="note"><div class="kicker">Notes</div><div class="muted">' + esc(draft.note) + "</div></div>" : ""}
  <div class="foot"><div><b>${issuer}</b><div class="muted">${esc(company.address.en)}</div></div>
    <div class="contact"><span class="url">waqia.sen.com.bd</span><br>${esc(company.email)}<br>${esc(company.phone)}</div></div>
  </html>`;
  const browser = await launchPdfBrowser();
  try {
    const page = await browser.newPage({
      javaScriptEnabled: false,
      serviceWorkers: "block",
      colorScheme: "light",
    });
    page.setDefaultTimeout(15000);
    await page.route("**/*", (route) => route.abort());
    await page.setContent(html);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await document.images[0].decode();
    });
    return await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `<div style="display:flex;justify-content:space-between;width:100%;padding:0 15mm;font:8pt Arial;color:#526580"><span>${local ? "Local preview · " : ""}${draft.number} · Draft</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: "15mm", bottom: "20mm", left: "15mm", right: "15mm" },
    });
  } finally {
    await browser.close();
  }
}
