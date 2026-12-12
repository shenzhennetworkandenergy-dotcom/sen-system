import { HomePageView } from "@/components/home/HomePageView";
import { getPublishedWebsiteContent } from "@/lib/public-website/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  return <HomePageView content={await getPublishedWebsiteContent("home")} />;
}
