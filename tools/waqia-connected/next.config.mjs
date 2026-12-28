import { fileURLToPath } from "node:url";

const catalogue = process.env.SEN_WAQIA_CATALOGUE==="public-v1";
if (process.env.NODE_ENV !== "production" && (process.env.SEN_WAQIA_CONNECTED !== "local-only" || process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_SUPABASE_URL !== (catalogue ? "http://127.0.0.1:46321" : "http://127.0.0.1:46301") ||
    process.env.SEN_CUSTOMER_EMAIL_SMTP_HOST !== "127.0.0.1" || process.env.SEN_CUSTOMER_EMAIL_SMTP_PORT !== (catalogue?"46323":"46303"))) {
  throw Error("Local demo only. Use node tools/waqia-connected/start.mjs --local");
}

const config = {
  poweredByHeader: false,
  webpack(config) {
    config.resolve.alias["@"] = fileURLToPath(new URL("../../", import.meta.url));
    return config;
  },
  devIndicators: false,
  experimental: { externalDir: true },
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Content-Security-Policy", value: "form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:" },
      { key: "Referrer-Policy", value: "same-origin" },
    ] }];
  },
};

export default config;
