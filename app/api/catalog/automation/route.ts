import { publicAutomation } from "@/lib/public-website/automation";
import { getBusinessCategory } from "@/lib/catalog/business-categories";
import { publicStockCount } from "@/lib/catalog/product-display";
import { garmentsFeedPageSize as pageSize, getPublicProducts } from "@/lib/catalog/products";
import { readWebsiteContent } from "@/lib/public-website/content";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "no-store" };
const slug = "industrial-automation";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const after = params.get("after");
  if ([...params].length > (after === null ? 0 : 1) || (after !== null && !/^[a-z0-9][a-z0-9_-]{0,179}$/.test(after))) {
    return Response.json({ error: "Invalid catalogue cursor." }, { status: 400, headers });
  }
  try {
    // Read only the published column. Missing settings must never open a paused store.
    const { data, error } = await createSupabaseAdminClient().from("public_website_pages")
      .select("published").eq("page", "automation").single();
    if (error || !data?.published) throw new Error("Store settings unavailable");
    const site = publicAutomation(readWebsiteContent("automation", data.published));
    if (site.storeStatus !== "open") {
      return Response.json({ category: slug, site: { storeStatus: "paused" }, items: [], nextCursor: null }, { headers });
    }
    const category = await getBusinessCategory(slug, { includeFields: false });
    const rows = category ? await getPublicProducts({ category: category.id, afterSlug: after, excludeArchived: true }) : [];
    const page = rows.slice(0, pageSize);
    const items = page.map((product) => {
      if (!category || product.business_category_id !== category.id || product.businessCategory.slug !== slug) {
        throw new Error("Category mismatch");
      }
      return {
        category: slug, id: product.id, slug: product.slug, sku: product.sku, model: product.model_number,
        name: product.name, brand: product.brand, type: product.product_type,
        description: product.short_description?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500) ?? "",
        photos: product.imageUrls, available: publicStockCount(product.available),
        price: product.sale_price ?? product.regular_price, currency: product.currency,
      };
    });
    return Response.json({ category: slug, site, items, nextCursor: rows.length > page.length ? page.at(-1)?.slug : null }, { headers });
  } catch {
    return Response.json({ error: "Automation catalogue temporarily unavailable." }, { status: 503, headers });
  }
}
