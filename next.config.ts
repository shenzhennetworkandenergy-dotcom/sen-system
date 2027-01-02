import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.AL_ATTARA_ORIGIN === "http://127.0.0.1:4317" ? {devIndicators:false as const} : {}),
  allowedDevOrigins: ["127.0.0.1", ...(process.env.SEN_WAQIA_USD_OFFICE === "admin-v1" && process.env.SEN_WAQIA_CONNECTED === "local-only" ? ["usd.localhost"] : [])],
  async headers() {
    return [
      { source: "/downloads/sen-english-1.2.0.apk", headers: [
        { key: "Content-Type", value: "application/vnd.android.package-archive" },
        { key: "Content-Disposition", value: 'attachment; filename="sen-english-1.2.0.apk"' },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
      { source: "/downloads/sen-android-2.0.0.apk", headers: [
        { key: "Content-Type", value: "application/vnd.android.package-archive" },
        { key: "Content-Disposition", value: "attachment" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
      { source: "/downloads/sen-android-2.0.1.apk", headers: [
        { key: "Content-Type", value: "application/vnd.android.package-archive" },
        { key: "Content-Disposition", value: "attachment" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
    ];
  },
  outputFileTracingIncludes: {
    "/admin/waqia-usd/quotations/*/pdf": ["./public/waqia-usd/store/waqia-company.svg", "./public/waqia/assets/manrope-latin.woff2"],
    "/downloads/attendance-receiver": ["./private-downloads/attendance-receiver/**/*.msi"],
    "**/hr/recruitment/**/pdf": ["./lib/hr/assets/*.ttf", "./public/brand/sen-official-logo.png"],
    "**/hr/recruitment/templates/sample/*": ["./lib/hr/assets/*.ttf", "./public/brand/sen-official-logo.png"],
    "**/hr/**/cards/*": ["./lib/hr/assets/*.ttf", "./public/brand/sen-official-logo.png"],
  },
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "52mb",
    },
  },
};

export default nextConfig;
