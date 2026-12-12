import type { Metadata } from "next";
import { NetworkPageView } from "@/components/layout/WebsiteInformationPages";
import { getPublishedWebsiteContent } from "@/lib/public-website/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Global Network", alternates: { canonical: "/global-network" } };

export default async function GlobalNetworkPage() {
  return <NetworkPageView content={await getPublishedWebsiteContent("network")} />;
}
