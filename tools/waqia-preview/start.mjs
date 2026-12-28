import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { existsSync, cpSync } from "node:fs";
import { spawn } from "node:child_process";
import { startFixtures } from "./fixtures.mjs";

if (process.argv[2] !== "--local") throw Error("Disabled. Specify --local to run the isolated preview.");
const dir = fileURLToPath(new URL(".", import.meta.url));
for (const filename of [".env", ".env.local", ".env.development", ".env.development.local"]) {
  if (existsSync(dir + filename)) throw Error("Preview must run without dotenv files.");
}
for (const asset of ["website", "waqia/assets"]) {
  cpSync(new URL("../../public/" + asset, import.meta.url), dir + "public/" + asset, { recursive: true });
}
const key = () => randomBytes(32).toString("hex");
const env = {
  NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", SEN_LOCAL_PREVIEW: "waqia-login",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:46201",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key(), SUPABASE_SECRET_KEY: key(),
  SEN_CUSTOMER_EMAIL_CODE_KEY: key(), SEN_CUSTOMER_PIN_KEY: key(),
  SEN_CUSTOMER_EMAIL_SMTP_HOST: "127.0.0.1", SEN_CUSTOMER_EMAIL_SMTP_PORT: "46202",
  SEN_CUSTOMER_EMAIL_FROM: "demo@example.test",
};
for (const k of ["PATH","SystemRoot","USERPROFILE","LOCALAPPDATA","HOME","TEMP","TMP","COMSPEC","PATHEXT","APPDATA"])
  if (process.env[k]) env[k] = process.env[k];
await startFixtures(env);
const next = fileURLToPath(new URL("../../node_modules/next/dist/bin/next", import.meta.url));
const child = spawn(process.execPath,[next, "dev", "--webpack", "-H", "127.0.0.1", "-p", "46200"],
  { cwd: dir, env, stdio: "inherit", windowsHide: true });
child.once("exit", code => process.exit(code ?? 1));
