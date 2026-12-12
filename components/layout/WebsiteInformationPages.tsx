import { MarketingPage } from "@/components/layout/MarketingPage";
import { routes } from "@/lib/constants/routes";
import { websitePhoneHref, type WebsiteContent } from "@/lib/public-website/content";
import { getWebsiteLanguage } from "@/lib/public-website/server";
import { localizeWebsiteContent, type WebsiteLanguage } from "@/lib/public-website/presentation";

function InformationCards({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <div className="grid gap-6 md:grid-cols-3">
        {items.map(([title, text], index) => (
          <article key={index} className="rounded-2xl border bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold text-slate-950">{title}</h2>
            <p className="mt-3 leading-7 text-slate-700">{text}</p>
          </article>
        ))}
    </div>
  );
}

export async function AboutPageView({ content: input }: { content: WebsiteContent<"about"> }) {
  const language = await getWebsiteLanguage();
  const content = localizeWebsiteContent(input, language);
  return (
    <MarketingPage language={language} eyebrow={language === "bn" ? "SEN সম্পর্কে" : "About SEN"} title={content.title} description={content.description}>
      <InformationCards items={[
        [content.cardOneTitle, content.cardOneText], [content.cardTwoTitle, content.cardTwoText], [content.cardThreeTitle, content.cardThreeText],
      ]} />
    </MarketingPage>
  );
}

export async function NetworkPageView({ content: input }: { content: WebsiteContent<"network"> }) {
  const language = await getWebsiteLanguage();
  const content = localizeWebsiteContent(input, language);
  return (
    <MarketingPage language={language} eyebrow={language === "bn" ? "বিশ্বব্যাপী নেটওয়ার্ক" : "Global Network"} title={content.title} description={content.description}>
      <InformationCards items={[
        [content.chinaTitle, content.chinaText], [content.bdTitle, content.bdText], [content.worldTitle, content.worldText],
      ]} />
    </MarketingPage>
  );
}

export async function ContactPageView({ content: input }: { content: WebsiteContent<"contact"> }) {
  const language: WebsiteLanguage = await getWebsiteLanguage();
  const bn = language === "bn";
  const content = localizeWebsiteContent(input, language);
  const addressLines = content.address.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return (
    <MarketingPage language={language} eyebrow={bn ? "SEN-এর সঙ্গে যোগাযোগ" : "Contact SEN"} title={content.title} description={content.description}>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-2xl font-semibold">{content.office}</h2>
          <address className="mt-4 space-y-3 not-italic leading-7 text-slate-700">
            {addressLines.map((line, index) => <p key={index}>{line}</p>)}
            <p><a className="font-semibold text-blue-700 underline" href={websitePhoneHref(content.phone)}>{content.phone}</a> {bn ? "(কল / হোয়াটসঅ্যাপ)" : "(Call/WhatsApp)"}</p>
            <p><a className="font-semibold text-blue-700 underline" href={`mailto:${content.email}`}>{content.email}</a></p>
          </address>
        </section>
        <section className="rounded-2xl border bg-blue-950 p-6 text-white shadow-sm sm:p-8">
          <h2 className="text-2xl font-semibold">{content.quoteTitle}</h2>
          <p className="mt-4 leading-7 text-blue-100">{content.quoteDescription}</p>
          <a href={routes.requestQuote} className="mt-6 inline-flex rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950">{content.quoteLabel}</a>
        </section>
      </div>
    </MarketingPage>
  );
}
