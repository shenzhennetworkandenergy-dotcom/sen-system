import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { launchPdfBrowser } from "@/lib/pdf/chromium";
import { initial } from "@/lib/waqia/content.mjs";
import { blankTerms, countryName, dateLabel, productUrl, type Draft } from "./office-model";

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
  // Pre-profile drafts retain the original printed identity and have no retrospective signature.
  const seller = draft.seller ?? {
    company: "Shenzhen Waqia Trading Limited",
    address: initial.contact.address.en,
    phone: initial.contact.phone,
    email: initial.contact.email,
    name: "",
    signature: "",
  };
  const terms = draft.terms ?? blankTerms;
  const amount = (cents: number) =>
    (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const text = (s: string) => esc(s || "Not specified");
  const lines = draft.items
    .map((item, i) => {
      const url = productUrl(item.slug);
      const [title, ...rest] = item.name.split(" – ");
      const description = rest.join(" – ") || (item.model && !title.includes(item.model) ? item.model : "");
      return `<tr>
      <td>${item.thumbnail ? `<img class="photo" alt="" src="${esc(item.thumbnail)}">` : `<span class="index">${String(i + 1).padStart(2, "0")}</span>`}</td>
      <td><b>${esc(title)}</b>${description ? `<div class="desc">${esc(description)}</div>` : ""}
        <div class="sku">${esc(item.sku)}</div>
        ${url ? `<a class="link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">View Product &#8599;</a>` : ""}
      </td>
      <td>${item.quantity}</td><td>${amount(item.cents)}</td><td><b>${amount(item.cents * item.quantity)}</b></td>
    </tr>`;
    })
    .join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(draft.number)}</title>
  <style>
    @font-face{font-family:Manrope;src:url(data:font/woff2;base64,${font.toString("base64")}) format("woff2");font-weight:200 900}
    *{box-sizing:border-box}
    body{margin:0;color:#151d3b;font:12.4px/1.43 Manrope,Arial,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
    h1,h2,p{margin:0}
    b,strong,h2{font-weight:800}
    header,.meta,.parties,.summary,.end,.parties>div, tr{break-inside:avoid}
    header,.meta,.parties,.summary,.signatures,.money{display:flex;justify-content:space-between}
    header{align-items:center;border-bottom:1px solid #d5def0;padding-bottom:16px;text-align:right}
    header img{width:260px;height:52px;object-fit:contain}
    h1{font-size:37px;letter-spacing:.5px;line-height:1.14;font-weight:850}
    .ref{color:#5632bf;letter-spacing:1.25px;font-size:14px;font-weight:850;margin-top:3px}
    .meta{border-bottom:1px solid #d5def0;align-items:center;padding:14px 0;gap:20px;color:#4e5a77}
    .meta b{margin-left:10px;color:#161c3c}
    .tag,.label,th{font-size:11px;letter-spacing:1.3px;font-weight:850;text-transform:uppercase}
    .tag{padding:5px 16px;background:#fff1ce;color:#905400}
    .label{color:#5530c6;margin-bottom:5px}
    .parties{padding:18px 0 21px}
    .parties>div:first-child{width:56%}
    .parties>div:last-child{width:42%}
    h2{font-size:15.1px;margin-bottom:4px}
    p,.desc,.money{color:#495978}
    p{white-space:pre-line;line-height:1.5}
    .contact{margin-top:2px;font-size:11.65px}
    table{table-layout:fixed;border-collapse:collapse;width:100%;font-size:13.4px}
    th,td{text-align:right;padding:11px 12px;vertical-align:middle}
    th{background:#161c39;color:white;white-space:nowrap;padding:12px}
    td{border-bottom:1px solid #d5def0}
    td:nth-child(-n+2), th:nth-child(-n+2){text-align:left}
    td:nth-child(3), th:nth-child(3){text-align:center}
    td:first-child{text-align:center;padding:8px}
    td:nth-child(2){font-size:13px}
    .photo{display:block;width:100%;height:86px;object-fit:contain}
    .index{font-size:22px;font-weight:800;color:#68768d}
    .desc{font-size:12px;margin-top:1px}
    .sku{font-size:11px;color:#5631c0;font-weight:850;letter-spacing:.45px;margin:3px 0 4px}
    a.link{display:inline-block;font-size:11px;line-height:1.3;font-weight:800;padding:5px 10px;border-radius:4px;color:#4825aa;background:#eee9fd;text-decoration:none}
    .summary{padding:19px 0;border-bottom:1px solid #d5def0}
    .shipment{width:53%}
    .shipment h2{font-size:17px}
    .totals{width:44%}
    .money{padding:0 14px 8px;font-size:13px}
    .money b{color:#151d3b}
    .grand{background:#5331bc;padding:10px 14px;color:white;font-size:16px;font-weight:800;align-items:center;margin-top:3px}
    .grand strong{font-size:21px}
    .end{padding-top:18px}
    .term{display:grid;grid-template-columns:117px auto;margin-top:6px}
    .signatures{margin-top:24px;gap:18%;align-items:stretch}
    .signatures>div{width:41%;border-top:1px solid #91a4cf;padding-top:7px;display:flex;flex-direction:column}
    .signature{height:47px;display:flex;align-items:center;margin:3px 0}
    .signature img{max-width:205px;max-height:47px;object-fit:contain}
    .signatures p{font-size:11.6px}
    .buyer{margin-top:auto;border-top:1px solid #aebad2;padding-top:5px}
    .notes{margin-top:8px}
  </style></head><body>
  <header>
    <img src="data:image/svg+xml;base64,${mark.toString("base64")}" alt="WAQIA">
    <div><h1>QUOTATION</h1><div class="ref">${esc(draft.number)}</div></div>
  </header>
  <div class="meta"><span class="tag">${local ? "Sample" : "Draft"}</span>
    <span>Issued <b>${dateLabel(draft.day)}</b></span>
    <span>Valid through <b>${draft.expiry ? dateLabel(draft.expiry) : "Not specified"}</b></span>
    <span style="margin-left:auto">Currency <b>USD</b></span>
  </div>
  <div class="parties">
    <div><div class="label">Seller</div><h2>${esc(seller.company)}</h2>
      <p>${esc(seller.address)}</p><p class="contact">${esc(seller.email)} · ${esc(seller.phone)}</p></div>
    <div><div class="label">Quoted to</div><h2>${esc(c.company || c.name)}</h2>
      <p>${[c.company && c.name, [c.address, countryName(c.country)].filter(Boolean).join(", "), c.email, c.phone].filter(Boolean).map(esc).join("<br>")}</p></div>
  </div>
  <table><colgroup><col style="width:20%"><col style="width:36%"><col style="width:8%"><col style="width:17%"><col style="width:19%"></colgroup>
    <thead><tr><th>Item</th><th>Description</th><th>Qty</th><th>Unit Price</th><th>Amount</th></tr></thead>
    <tbody>${lines}</tbody>
  </table>
  <div class="summary">
    <div class="shipment"><div class="label">Shipment</div><h2>${text(terms.route)}</h2><p>${esc(terms.transport)}</p><p>${esc(terms.packing)}</p></div>
    <div class="totals">
      <div class="money">Goods subtotal <b>${amount(draft.total - terms.freight)}</b></div>
      <div class="money">Freight <b>${amount(terms.freight)}</b></div>
      <div class="money grand">Total (USD) <strong>${amount(draft.total)}</strong></div>
    </div>
  </div>
  <div class="end">
    <div class="label">Commercial terms</div>
    <div class="term"><b>Payment</b><p>${text(terms.payment)}</p></div>
    <div class="term"><b>Dispatch</b><p>${text(terms.dispatch)}</p></div>
    <div class="term"><b>Exclusions</b><p>${text(terms.exclusions)}</p></div>
    ${draft.note ? `<div class="term notes"><b>Notes</b><p>${esc(draft.note)}</p></div>` : ""}
    <div class="signatures">
      <div><b>Authorized Signature</b>
        <div class="signature">${seller.signature ? `<img src="${esc(seller.signature)}" alt="Authorized signature">` : ""}</div>
        <b>${esc(seller.name)}</b><p>Manager Sales</p></div>
      <div><b>Accepted by the buyer</b><p class="buyer">Name, signature and date</p></div>
    </div>
  </div></body></html>`;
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
      await Promise.all(Array.from(document.images, (img) => img.decode()));
    });
    return await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: `<div style="position:absolute;top:0;left:0;display:flex;width:100%;height:7px;print-color-adjust:exact;-webkit-print-color-adjust:exact"><div style="width:82%;background:#5331bc"></div><div style="width:18%;background:#ebac2a"></div></div>`,
      footerTemplate: `<div style="margin:0 12mm;width:100%;display:flex;justify-content:space-between;border-top:1px solid #d5def0;padding-top:12px;font:8.5pt Arial;color:#495978"><span style="border-left:4px solid #eba928;padding-left:10px;-webkit-print-color-adjust:exact">${local ? "Sample only. Buyer, signature and terms are illustrative." : "Draft quotation · " + esc(draft.number) + " · waqia.sen.com.bd"}</span><strong><span class="pageNumber"></span> / <span class="totalPages"></span></strong></div>`,
      margin: { top: "10mm", bottom: "19mm", left: "12mm", right: "12mm" },
    });
  } finally {
    await browser.close();
  }
}
