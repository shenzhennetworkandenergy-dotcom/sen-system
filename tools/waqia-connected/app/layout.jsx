import "./connected.css";
import { headers } from "next/headers";

export const metadata = {
  title: "深圳万吉亚贸易有限公司 · Shenzhen Waqia",
  icons: { icon: "/waqia/assets/waqia-logo.webp" },
  robots: { index: false, follow: false },
};

export default async function Layout({ children }) {
  const english = (await headers()).get("x-waqia-lang") === "en";
  return <html lang={english ? "en" : "zh-CN"} data-scroll-behavior="smooth" className="h-full antialiased">
    <body className="min-h-full">{children}</body>
  </html>;
}
