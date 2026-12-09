import "server-only";

import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

export async function launchPdfBrowser(configured = process.env.WHATSAPP_PDF_BROWSER_PATH?.trim()) {
  const candidates = configured ? [configured] : process.platform === "win32"
    ? [path.join(process.env.ProgramFiles ?? "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe")]
    : ["/usr/bin/chromium", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
  const executablePath = candidates.find((candidate) => path.isAbsolute(candidate) && existsSync(candidate));
  if (!executablePath) throw new Error("The ERP PDF browser is unavailable.");
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(?:PATH|SYSTEMROOT|WINDIR|HOME|USERPROFILE|LOCALAPPDATA|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i.test(key),
  ));
  return chromium.launch({
    executablePath, env, chromiumSandbox: true, timeout: 15_000, args: ["--no-proxy-server"],
  });
}
