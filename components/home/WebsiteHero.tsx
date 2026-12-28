import Image from "next/image";
import type { WebsiteContent } from "@/lib/public-website/content";
import type { WebsiteLanguage } from "@/lib/public-website/presentation";
import { websiteImagePath } from "@/lib/public-website/server";
import { BusinessOrbit, type OrbitCategory } from "./BusinessOrbit";

type Icon = "globe" | "layers" | "tools" | "handshake" | "people" | "infinity";

const strokes: Record<Icon, string> = {
  globe: "M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20m0 0c2.5-2.7 4-6 4-10s-1.5-7.3-4-10c-2.5 2.7-4 6-4 10s1.5 7.3 4 10M3 8h18M3 16h18",
  layers: "m12 2 10 5-10 5L2 7l10-5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  tools: "M14.7 6.3a4.5 4.5 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4.5 4.5 0 0 0 5.4-5.4L15 12l-3-3 2.7-2.7ZM17 4l3.2 3.2M9 7 6 4l-2 2 3 3m9 7 4 4",
  handshake: "m2 12 4-7 4 2m12 5-4-7-4 2h-3l-4 4 2 2 3-2 6 5m-16-4 5 6 5 3 6-5m-8-1 4 4m-6-2 3 3",
  people: "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2h12Zm-6-9a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-8a4 4 0 0 1 0 8m1 3a4 4 0 0 1 3 4v2h-3M2 21H1v-2a4 4 0 0 1 2-3",
  infinity: "M12 12c-3-4-4-5-6.5-5a5 5 0 1 0 0 10c2.5 0 3.5-1 6.5-5s4-5 6.5-5a5 5 0 1 1 0 10c-2.5 0-3.5-1-6.5-5Z",
};

function LineIcon({ icon }: { icon: Icon }) {
  return <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={strokes[icon]} /></svg>;
}

export function WebsiteHero({ content, categories, draft, language }: {
  content: WebsiteContent<"home">;
  categories: OrbitCategory[];
  draft?: boolean;
  language: WebsiteLanguage | "zh-CN";
}) {
  const background = content.background ? websiteImagePath(content.background, draft) : "/website/skyline.webp";
  const texture = content.globe ? websiteImagePath(content.globe, draft) : "/website/earth.webp";
  const services = [[content.serviceOne, "globe"], [content.serviceTwo, "layers"], [content.serviceThree, "tools"], [content.serviceFour, "handshake"]] as const;
  const benefits = [[content.benefitOne, "globe"], [content.benefitTwo, "layers"], [content.benefitThree, "people"], [content.benefitFour, "infinity"]] as const;
  return (
    <section className="website-hero" lang={language}>
      <Image className="website-backdrop" src={background} alt="" fill unoptimized loading="eager" />
      <div className="website-hero-inner">
        <div className="website-hero-copy">
          <h1>{content.title}<br />{content.titleAccent}</h1>
          <p>{content.description}</p>
          <ul className="website-services">
            {services.map(([text, icon]) => <li key={icon}><LineIcon icon={icon} />{text}</li>)}
          </ul>
          <a className="website-explore" href={content.productsHref === "/#categories" ? "#categories" : content.productsHref}>
            {content.productsLabel}<span aria-hidden="true">↗</span>
          </a>
        </div>
        <BusinessOrbit categories={categories} texture={texture} bengali={language === "bn"} chinese={language === "zh-CN"} />
      </div>
      <ul className="website-benefits">
        {benefits.map(([text, icon]) => <li key={icon}><LineIcon icon={icon} /><span>{text}</span></li>)}
      </ul>
    </section>
  );
}
