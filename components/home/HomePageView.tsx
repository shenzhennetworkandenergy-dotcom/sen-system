import { WebsiteHero } from "@/components/home/WebsiteHero";
import { WebsiteHeader } from "@/components/layout/WebsiteHeader";
import { PaymentMethods } from "@/components/payments/PaymentMethods";
import { Container } from "@/components/ui/Container";
import type { WebsiteContent } from "@/lib/public-website/content";
import { getWebsiteLanguage, websiteImagePath } from "@/lib/public-website/server";
import { localizeWebsiteContent } from "@/lib/public-website/presentation";
import { websiteCategoryCards, websiteOrbitCards } from "@/lib/public-website/category-display";
import { getBusinessCategories } from "@/lib/catalog/business-categories";

export async function HomePageView({ content, draft, headerDraft }: {
  content: WebsiteContent<"home">; draft?: boolean; headerDraft?: WebsiteContent<"header">;
}) {
  const [language, categories] = await Promise.all([
    getWebsiteLanguage(), getBusinessCategories().catch(() => []),
  ]);
  const localized = localizeWebsiteContent(content, language);
  const cards = websiteCategoryCards(categories, localized, language, (image) => websiteImagePath(image, draft));
  return (
    <div className="public-experience">
      <WebsiteHeader draft={headerDraft} preview={Boolean(headerDraft)} />
      <main lang={language}>
        <WebsiteHero content={localized} categories={websiteOrbitCards(cards)} draft={draft} language={language} />
      </main>
      <footer className="website-payment-strip">
        <Container><PaymentMethods /></Container>
      </footer>
    </div>
  );
}
