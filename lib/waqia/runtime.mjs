// Server-only configuration. No runtime overrides from the request or a query parameter.
export const portalDirectory = "/var/lib/sen-erp/waqia-portal-v1";
export const publicHost = "shenzhenwaqia.sen.com.bd";
export const localHost = "127.0.0.1:46302";
export const source = "http://127.0.0.1:46301";

// The separate catalogue preview must not share the original demo's fixtures or login.
const preview = env => env.NODE_ENV === "development" && env.SEN_WAQIA_CATALOGUE === "public-v1";
export const catalogueEnabled = env => env.SEN_WAQIA_CATALOGUE === "public-v1" && connected(env);
export function localOnly(env) {
  return env.NODE_ENV === "development" && env.SEN_WAQIA_CONNECTED === "local-only" &&
    !!env.SEN_SHENZHEN_TEST_DIR && env.SEN_SHENZHEN_TEST_DIR.includes("sen-sz-connected-") &&
    (env.NEXT_PUBLIC_SUPABASE_URL === (preview(env) ? "http://127.0.0.1:46321" : source) ||
      (env.SEN_WAQIA_USD_OFFICE === "admin-v1" && env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:46331")) &&
    env.SEN_SHENZHEN_CUSTOMERS === "central-admin";
}
export function productionPortal(env) {
  return env.NODE_ENV === "production" && env.SEN_WAQIA_CONNECTED === "portal-v1" &&
    env.SEN_SHENZHEN_CUSTOMERS === "central-admin" && !env.SEN_SHENZHEN_TEST_DIR &&
    /^[a-f0-9]{64}$/i.test(env.SEN_WAQIA_CATALOG_KEY || "") && env.NEXT_PUBLIC_SUPABASE_URL !== source &&
    !["http://127.0.0.1:46321","http://127.0.0.1:46331"].includes(env.NEXT_PUBLIC_SUPABASE_URL);
}
export function connected(env) {
  return localOnly(env) || productionPortal(env);
}
export function workspace() {
  if (productionPortal(process.env)) return portalDirectory;
  if (localOnly(process.env) && process.env.SEN_SHENZHEN_TEST_DIR) return process.env.SEN_SHENZHEN_TEST_DIR;
  throw Error("Shenzhen portal disabled");
}
export function storeOrigin(env) {
  if (productionPortal(env)) return "https://" + publicHost;
  if (localOnly(env)) return preview(env) ? "http://127.0.0.1:46322" : "http://" + localHost;
  throw Error("Shenzhen portal disabled");
}
export function catalogHost(env) {
  if (productionPortal(env)) return "127.0.0.1:13101";
  if (localOnly(env)) return preview(env) ? "127.0.0.1:46320" : "127.0.0.1:46300";
  throw Error("Shenzhen portal disabled");
}
export function addressAllowed(email, live) {
  if (!email || email.length>150 || email.split("@")[0].length>64) return false;
  if (!live) return /^[a-z0-9._+-]+@example\.test$/.test(email);
  return /^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(email) &&
    !/\.(test|localhost|invalid|example)$|@example\.(com|net|org)$/.test(email);
}
export function requireProductionMail(env) {
  const keys=[env.SEN_CUSTOMER_EMAIL_CODE_KEY,env.SEN_CUSTOMER_PIN_KEY,env.SEN_WAQIA_CATALOG_KEY];
  if (!productionPortal(env) || !keys.every(k=>/^[a-f0-9]{64}$/i.test(k||"")) ||
      new Set(keys.map(k=>k.toLowerCase())).size!==3 ||
      !env.SEN_CUSTOMER_EMAIL_FROM || /[\r\n]/.test(env.SEN_CUSTOMER_EMAIL_FROM) ||
      !env.SEN_CUSTOMER_EMAIL_SMTP_HOST || !["465","587"].includes(env.SEN_CUSTOMER_EMAIL_SMTP_PORT) ||
      !env.SEN_CUSTOMER_EMAIL_SMTP_USER || !env.SEN_CUSTOMER_EMAIL_SMTP_PASSWORD ||
      env.NODE_TLS_REJECT_UNAUTHORIZED==="0" || env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY)
    throw Error("Invalid storefront environment");
}
