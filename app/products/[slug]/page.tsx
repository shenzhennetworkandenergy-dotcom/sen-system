/* eslint-disable @next/next/no-html-link-for-pages */
import {brandOrigin,brandRequest,category,fragranceSizes} from "@/lib/attara/access";
import {attaraCheckoutTarget} from "@/lib/attara/order";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { PublicFooter } from "@/components/layout/PublicFooter";
import { WebsiteHeader } from "@/components/layout/WebsiteHeader";
import { ProductImageGallery } from "@/components/catalog/ProductImageGallery";
import { ProductPurchasePanel } from "@/components/catalog/ProductPurchasePanel";
import { Container } from "@/components/ui/Container";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPublicProduct } from "@/lib/catalog/products";
import { catalogueTheme, categoryStyle } from "@/lib/catalog/themes";
import { addToCartAction, orderNowAction } from "@/app/cart/actions";
import { startConversationAction } from "@/app/account/messages/actions";
import { getCurrentProfile } from "@/lib/auth/session";
import { customerContactEmail } from "@/lib/auth/powersemi-credentials";
import { readEpsProductSelection } from "@/lib/orders/eps-product-checkout";
import { checkoutBillingChoice } from "@/lib/customers/billing-server";
import { shippingContact } from "@/lib/orders/quick-shipping";
import { availableEpsGateway } from "@/lib/payments/eps-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkoutProductWithEps } from "./eps-actions";
import {
  hasPublicPrice,
  publicStockLabel,
  schemaAvailability,
} from "@/lib/catalog/product-display";

export const dynamic = "force-dynamic";

function plainText(value: string | null) {
  return value?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() || null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const product = await getPublicProduct((await params).slug);
  const brand=await brandRequest();
  if (!product || (brand && product.business_category_id!==(await category()).id)) return { title: "Product not found" };
  return {
    title: product.name,
    description: plainText(product.short_description) ?? plainText(product.description)?.slice(0, 155) ?? `Explore ${product.name} from ${brand?"Al Attara":"SEN"}.`,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.name,
      description: plainText(product.short_description) ?? `Explore ${product.name} from ${brand?"Al Attara":"SEN"}.`,
      type: "website",
      url: `/products/${product.slug}`,
      images: product.images[0]
        ? [{ url: product.images[0].url, alt: product.images[0].alt }]
        : undefined,
    },
  };
}

function money(amount: number | null, currency: string) {
  return amount === null ? null : new Intl.NumberFormat("en", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
}

export default async function PublicProductDetailPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const notice=await searchParams;
  const product = await getPublicProduct((await params).slug);
  const attara=await brandRequest();
  if (!product || (attara && product.business_category_id!==(await category()).id)) notFound();
  const price = product.sale_price ?? product.regular_price;
  const initialSelection = notice.buy === "1" ? readEpsProductSelection(notice.qty, notice.variation ?? null) : null;
  const hasSellableStock = product.product_type === "variable"
    ? product.variations.some((variation) => variation.available > 0 && hasPublicPrice(variation.sale_price ?? variation.regular_price))
    : product.available > 0 && hasPublicPrice(price);
  let eps = null;
  if (!attara && product.currency === "BDT" && hasSellableStock) {
    const [gateway, { user, profile }] = await Promise.all([availableEpsGateway(), getCurrentProfile()]);
    if (gateway && !user) {
      eps = { operationId: randomUUID(), signedIn: false, testMode: gateway.test_mode, email: "", name: "", phone: "", addresses: [] };
    } else if (gateway && profile?.status === "active" && !profile.archived_at && ["customer", "admin"].includes(profile.role)) {
      const { data: addresses, error } = await createSupabaseAdminClient().from("customer_addresses")
        .select("id,recipient_name,phone,address_line_1,address_line_2,city,postal_code,country_code,is_default_shipping")
        .eq("profile_id", profile.id).order("is_default_shipping", { ascending: false }).order("created_at");
      if (!error) eps = {
        operationId: randomUUID(), signedIn: true, testMode: gateway.test_mode, email: customerContactEmail(profile.email, user?.email),
        ...shippingContact(profile), billing: await checkoutBillingChoice(profile.id), addresses: addresses ?? [],
      };
    }
  }
  const theme = catalogueTheme(product.businessCategory);
  const specifications = product.specifications && typeof product.specifications === "object" && !Array.isArray(product.specifications)
    ? Object.entries(product.specifications as Record<string, unknown>)
    : [];
  const sizes=attara?await fragranceSizes(product):[];
  const bottles=attara ? product.sku?.match(/^SEN-AL-ATTARA-COMBO-PACK-\d{2}-([2-5])-/)?.[1] : undefined;
  const facts = [
    ...(!attara?[["SKU",product.sku]]:[]),
    ["Model number", product.model_number],
    ["Manufacturer part number", product.manufacturer_part_number],
    ["Brand", product.brand?.name],
    ["Category", product.businessCategory.name],
    ["Country of origin", product.country_of_origin],
    ...(!attara?[["Serial tracking", product.serial_tracking_required ? "Required" : "Not required"]]:[]),
  ];
  const variationImages = product.variations.flatMap((variation) => variation.image ? [{ ...variation.image, variationId: variation.id }] : []);

  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: product.sku,
    mpn: product.manufacturer_part_number || undefined,
    brand: product.brand?.name
      ? { "@type": "Brand", name: product.brand.name }
      : undefined,
    description:
      plainText(product.short_description) ?? plainText(product.description),
    image: product.images.map((image) => image.url),
    category: product.businessCategory.name,
    url: `${attara?brandOrigin():"https://sen.com.bd"}/products/${product.slug}`,
    offers:
      price !== null
        ? {
            "@type": "Offer",
            price,
            priceCurrency: product.currency,
            availability: schemaAvailability(
              product.available,
              product.incoming,
              product.allow_backorders,
            ),
            url: `${attara?brandOrigin():"https://sen.com.bd"}/products/${product.slug}`,
          }
        : undefined,
  };

  return <div className="public-experience catalogue-theme catalogue-theme-dynamic" style={categoryStyle(theme)}>
    <JsonLd data={productSchema} />
    {!attara && <WebsiteHeader />}
    <main className="catalogue-theme-surface">
      <Container className="py-6"><nav className="text-sm text-slate-500" aria-label="Breadcrumb"><a href="/">Home</a><span className="mx-2">/</span><a href="/products">Products</a><span className="mx-2">/</span><span className="text-slate-800">{product.name}</span></nav></Container>
      <section className="pb-14" data-bottles={bottles}><Container><div className="grid gap-8 lg:grid-cols-[1.05fr_.95fr]">
        <ProductImageGallery
          images={product.images}
          variationImages={variationImages}
          category={product.businessCategory.name}
        />
        <div className="catalogue-theme-panel rounded-3xl border p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-700">{product.brand?.name ?? (attara?"Al Attara":"SEN sourced technology")}</p>
          <h1 className="mt-3 break-words text-2xl font-semibold leading-tight tracking-tight text-[#10152f] sm:text-4xl">{product.name}</h1>
          {product.short_description ? <div className="product-rich-content mt-5 text-base leading-7 text-slate-600 sm:text-lg" dangerouslySetInnerHTML={{ __html: product.short_description }} /> : attara?null:<p className="mt-5 text-slate-600">Enterprise-grade equipment sourced, verified and supported through SEN.</p>}
          {sizes.length>1 && <nav className="aa-sizes" aria-label="Bottle size">
            {sizes.map(row=><a key={row.ml} href={'/products/'+encodeURIComponent(row.slug)}
              aria-current={row.slug===product.slug?'page':undefined}>{row.ml} ml</a>)}
          </nav>}
          <div className="mt-6 flex flex-wrap gap-3"><span className={`rounded-full px-4 py-2 text-sm font-semibold ${product.available > 0 ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{attara && product.available<1?"Out of stock":publicStockLabel(product.available)}</span>{product.incoming > 0 ? <span className="rounded-full bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">Incoming: {product.incoming}</span> : null}{!attara && <span className="rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">SKU: {product.sku}</span>}{!attara && product.model_number ? <span className="rounded-full bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800">Model: {product.model_number}</span> : null}</div>
          <div className="mt-7 border-y py-6">{hasPublicPrice(price) ? <div className="flex items-end gap-3"><strong className="text-3xl text-[#10152f]">{money(price, product.currency)}</strong>{product.sale_price !== null && product.regular_price !== null ? <span className="pb-1 text-lg text-slate-400 line-through">{money(product.regular_price, product.currency)}</span> : null}</div> : <strong className="text-2xl text-[#10152f]">Price on request</strong>}<p className="mt-2 text-sm text-slate-500">{attara?"Order Now takes you directly to SEN for payment.":"Final pricing may vary by configuration, quantity, delivery and project requirements."}</p></div>
          {!attara && <p className="catalogue-theme-tagline mt-5 text-sm font-semibold">{theme.tagline}</p>}
          {notice.success?<p className="mt-5 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice.success}</p>:null}
          {notice.error?<p className="mt-5 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{notice.error}</p>:null}
          <ProductPurchasePanel
            attara={attara}
            attaraCheckout={attara ? attaraCheckoutTarget()?.action : undefined}
            productName={product.name}
            productSlug={product.slug}
            productType={product.product_type}
            currency={product.currency}
            price={price}
            available={product.available}
            incoming={product.incoming}
            allowBackorders={product.allow_backorders}
            variations={product.variations}
            initialSelection={initialSelection}
            eps={eps}
            epsAction={checkoutProductWithEps.bind(null, { id: product.id, slug: product.slug })}
            addAction={addToCartAction.bind(null, product.id, product.slug)}
            orderAction={orderNowAction.bind(null, product.id, product.slug)}
            conversationAction={startConversationAction.bind(null, product.id)}
          />
        </div>
      </div></Container></section>
      <section className="border-y bg-white py-14"><Container><div className="grid gap-10 lg:grid-cols-[1.35fr_.65fr]">
        <div><h2 className="text-3xl font-semibold text-[#10152f]">Product overview</h2>{product.description ? <div className="product-rich-content mt-5 text-base leading-8 text-slate-600" dangerouslySetInnerHTML={{ __html: product.description }} /> : <p className="mt-5 text-slate-600">{attara ? <a href="/contact">Contact us about this fragrance →</a> : "Contact SEN for a complete product consultation and configuration review."}</p>}
          {specifications.length ? <div className="mt-10"><h2 className="text-3xl font-semibold text-[#10152f]">{attara?"Fragrance details":"Technical specifications"}</h2><dl className="mt-5 overflow-hidden rounded-2xl border">{specifications.map(([key, value], index) => <div key={key} className={`grid gap-2 px-5 py-4 sm:grid-cols-[14rem_1fr] ${index ? "border-t" : ""}`}><dt className="font-semibold capitalize text-slate-800">{key.replaceAll("_", " ")}</dt><dd className="text-slate-600">{Array.isArray(value) ? value.join(", ") : typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>)}</dl></div> : null}
        </div>
        <aside><div className="rounded-2xl border bg-[#f7f9ff] p-6"><h2 className="text-xl font-semibold text-[#10152f]">Product information</h2><dl className="mt-5 space-y-4">{facts.map(([label, value]) => <div key={label} className="border-b pb-3 last:border-0"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 font-medium text-slate-800">{value || "—"}</dd></div>)}</dl></div>{product.warranty_information ? <div className="mt-5 rounded-2xl border bg-white p-6"><h2 className="text-xl font-semibold text-[#10152f]">Warranty</h2><p className="mt-3 leading-7 text-slate-600">{product.warranty_information}</p></div> : null}</aside>
      </div></Container></section>
    </main>
    {!attara && <PublicFooter />}
  </div>;
}
