import type { Metadata } from "next";
import { ContactPageView } from "@/components/layout/WebsiteInformationPages";
import { getPublishedWebsiteContent } from "@/lib/public-website/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contact SEN",
  description:
    "Contact SEN in Dhaka for enterprise technology products, sourcing, quotations and project support.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage() {
  return <ContactPageView content={await getPublishedWebsiteContent("contact")} />;
}
