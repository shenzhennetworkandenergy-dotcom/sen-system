import type { Metadata } from "next";
import {readPage} from "@/lib/attara/pages";
import {appearance} from "@/lib/attara/appearance";
import {brandOrigin,brandRequest} from "@/lib/attara/access";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { siteConfig } from "@/config/site";
import { NavigationProgress } from "@/components/ui/NavigationProgress";
import { JsonLd } from "@/components/seo/JsonLd";
import "./globals.css";

export async function generateMetadata():Promise<Metadata> {
  if(await brandRequest())return {
    metadataBase:new URL(brandOrigin()!),title:{default:'Al Attara',template:'%s | Al Attara'},
    applicationName:'Al Attara',description:'Explore Al Attara perfumes and attars.',
    icons:{icon:'/assets/al-attara.svg'}
  }
  return {
  metadataBase: new URL("https://sen.com.bd"),
  title: { default: "SEN — Shenzhen Energy & Networks", template: "%s | SEN" },
  description: siteConfig.description,
  applicationName: siteConfig.company.shortName,
  keywords: ["enterprise networking", "servers Bangladesh", "technology sourcing China", "energy equipment", "medical equipment", "SEN Bangladesh"],
  alternates: { canonical: "/" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/icon.png", sizes: "64x64", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/manifest.webmanifest",
  openGraph: { title: "SEN — Shenzhen Energy & Networks", description: siteConfig.description, type: "website", url: "/", siteName: "SEN", locale: "en_BD", images: [{ url: "/brand/sen-official-logo.png", alt: siteConfig.company.logoAlt }] },
  twitter: { card: "summary", title: "SEN — Shenzhen Energy & Networks", description: siteConfig.description },
  robots: { index: true, follow: true },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if (await brandRequest()) {
    const origin=brandOrigin()!;
    const db=createSupabaseAdminClient();
    const { data:pages }=await db.from("attara_pages").select("page_key,title,photo,body,visible").in("page_key",["identity","company","contact","appearance","navigation","products","about","news"]);
    const navigation=pages?.find(page=>page.page_key==="navigation")?.body?.split(",").map((key:string)=>key.trim());
    const show=(key:string)=>(!navigation || navigation.includes(key)) && pages?.find(page=>page.page_key===key)?.visible!==false;
    const background=pages?.find(page=>page.page_key==="appearance" && page.visible);
    const photo=background?.photo?(await db.storage.from("attara-pages").createSignedUrl(background.photo,3600)).data?.signedUrl:null;
    const palette=appearance(background?.body,photo);
    const identity=pages?.find(page=>page.page_key==="identity");
    const company=readPage("company",pages?.find(page=>page.page_key==="company"));
    const contact=pages?.find(page=>page.page_key==="contact");
    const digits=readPage("contact",contact).fields.whatsapp.replace(/\D/g,"");
    const mark=identity?.photo?(await db.storage.from("attara-pages").createSignedUrl(identity.photo,3600)).data?.signedUrl:null;
    const name=identity?.title || "Al Attara";
    return <html lang="en" className="aa-sen" data-scroll-behavior="smooth"
      data-tone={palette.tone} data-contrast={palette.contrast}
      style={{"--aa-bg":palette.colour,"--aa-image":palette.image} as React.CSSProperties}>
      <head>
        {/* The theme ships in the standalone storefront. The SEN bundle has no copy. */}
        <link rel="stylesheet" href={origin+"/assets/portal.css"}/>
      </head>
      <body>
        <div className="aa-bar">
          <a href={origin+"/"} className="aa-mark"><Image unoptimized src={mark||"/assets/al-attara.svg"} alt="" width={38} height={46}/>{name}</a>
          <nav>
            {show("products") && <><a href={origin+"/products"}>Shop</a>
              <a className="aa-wide" href={origin+"/products?view=collection"}>Collection</a></>}
            {show("about") && <a className="aa-wide" href={origin+"/about"}>About us</a>}
            {show("news") && <a className="aa-wide" href={origin+"/news"}>Journal</a>}
            {show("contact") && <a className="aa-wide" href={origin+"/contact"}>Contact us</a>}
            <Link href="/account">My account</Link>
            <Link className="aa-wide" href="/account/orders">My orders</Link>
            <Link href="/cart">Cart</Link>
          </nav>
        </div>
        {children}
        <footer className="aa-foot">
          <span>© {new Date().getFullYear()} {company.body} <a href={origin+"/"}>{company.title}</a></span>
          {contact?.visible!==false && <nav>
            <a href={origin+"/contact"}>Contact us</a>
            <a href={"https://wa.me/"+digits} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>
          </nav>}
        </footer>
      </body>
    </html>;
  }
  return <html lang="en" className="h-full antialiased" data-scroll-behavior="smooth"><body suppressHydrationWarning className="min-h-full flex flex-col"><JsonLd data={{"@context":"https://schema.org","@type":"Organization",name:siteConfig.company.fullName,alternateName:siteConfig.company.shortName,url:"https://sen.com.bd",logo:"https://sen.com.bd/brand/sen-official-logo.png",description:siteConfig.description,contactPoint:{"@type":"ContactPoint",telephone:"+8801805226599",contactType:"sales and customer support",areaServed:["BD","CN"],availableLanguage:["English","Bengali"]},address:{"@type":"PostalAddress",streetAddress:"House 67, Level 3, Laboratory Road, New Elephant Road",addressLocality:"Dhaka",postalCode:"1205",addressCountry:"BD"}}}/><JsonLd data={{"@context":"https://schema.org","@type":"WebSite",name:siteConfig.company.fullName,url:"https://sen.com.bd",potentialAction:{"@type":"SearchAction",target:"https://sen.com.bd/products?q={search_term_string}","query-input":"required name=search_term_string"}}}/><Suspense fallback={null}><NavigationProgress/></Suspense>{children}</body></html>;
}
