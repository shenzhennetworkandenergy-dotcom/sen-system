import { fileURLToPath } from "node:url";

if (process.env.SEN_LOCAL_PREVIEW !== "waqia-login" || process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:46201" ||
    process.env.SEN_CUSTOMER_EMAIL_SMTP_HOST !== "127.0.0.1" || process.env.SEN_CUSTOMER_EMAIL_SMTP_PORT !== "46202") {
  throw Error("Local demo only. Use node tools/waqia-preview/start.mjs --local");
}

const config = {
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
