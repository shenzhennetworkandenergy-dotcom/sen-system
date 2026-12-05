import "server-only";

import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { WhatsappFailure } from "./cloud";
import { payrollPrintProofHeader } from "./document-link";

function browserPath() {
  const configured = process.env.WHATSAPP_PDF_BROWSER_PATH?.trim();
  const candidates = configured ? [configured] : process.platform === "win32"
    ? [path.join(process.env.ProgramFiles ?? "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe")]
    : ["/usr/bin/chromium", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
  return candidates.find((candidate) => path.isAbsolute(candidate) && existsSync(candidate));
}

function printPageUrl(token: string) {
  const origin = new URL(process.env.WHATSAPP_PDF_RENDER_ORIGIN ?? "http://127.0.0.1:3000");
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1"
    || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("Invalid PDF renderer origin");
  }
  return new URL("/whatsapp/documents/" + encodeURIComponent(token), origin);
}

export async function renderWhatsappDocumentPdf(token: string, payrollPrintProof?: string) {
  const executablePath = browserPath();
  if (!executablePath) throw new WhatsappFailure("unavailable", "The ERP PDF renderer is unavailable. Contact your administrator.");
  try {
    const url = printPageUrl(token);
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      /^(?:PATH|SYSTEMROOT|WINDIR|HOME|USERPROFILE|LOCALAPPDATA|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i.test(key),
    ));
    const browser = await chromium.launch({
      executablePath, env, chromiumSandbox: true, timeout: 15_000, args: ["--no-proxy-server"],
    });
    try {
      const page = await browser.newPage({ colorScheme: "light", serviceWorkers: "block" });
      page.setDefaultTimeout(15_000);
      await page.route("**/*", (route) => {
        const request = route.request();
        if (new URL(request.url()).origin !== url.origin || request.method() !== "GET") return route.abort();
        if (payrollPrintProof && request.url() === url.href) {
          return route.continue({ headers: { ...request.headers(), [payrollPrintProofHeader]: payrollPrintProof } });
        }
        return route.continue();
      });
      const response = await page.goto(url.href, { waitUntil: "load" });
      if (!response?.ok() || page.url() !== url.href) throw new Error("Document page is unavailable");
      const filename = await page.locator("[data-print-file-name]").getAttribute("data-print-file-name");
      if (!filename?.endsWith(".pdf")) throw new Error("Document print filename is missing");
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => {
        for (const image of document.querySelectorAll<HTMLImageElement>("main img")) image.loading = "eager";
      });
      await page.waitForFunction(() => document.fonts.status === "loaded"
        && Array.from(document.querySelectorAll<HTMLImageElement>("main img"))
          .every((image) => image.complete && image.naturalWidth > 0));
      const deadline = AbortSignal.timeout(15_000);
      const pdf = await Promise.race([
        page.pdf({ preferCSSPageSize: true, printBackground: true }),
        new Promise<never>((_, reject) => deadline.addEventListener("abort", () => reject(deadline.reason), { once: true })),
      ]);
      return { pdf, filename };
    } finally {
      await browser.close();
    }
  } catch {
    throw new WhatsappFailure("unavailable", "The ERP could not create the PDF. Reopen this document to try again.");
  }
}
