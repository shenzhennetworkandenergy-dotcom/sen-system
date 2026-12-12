import type { Metadata } from "next";
import { AboutPageView } from "@/components/layout/WebsiteInformationPages";
import { getPublishedWebsiteContent } from "@/lib/public-website/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About SEN",
  description:
    "Learn how Shenzhen Energy & Networks connects China-based technology sourcing with Bangladesh operations and global project delivery.",
  alternates: { canonical: "/about" },
};

export default async function AboutPage() {
  return <AboutPageView content={await getPublishedWebsiteContent("about")} />;
}
