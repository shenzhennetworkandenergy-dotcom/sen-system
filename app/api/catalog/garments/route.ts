import { getBusinessCategory } from "@/lib/catalog/business-categories";
import { publicStockCount } from "@/lib/catalog/product-display";
import { garmentsFeedPageSize, getPublicProducts } from "@/lib/catalog/products";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const cursors = new URL(request.url).searchParams.getAll("after");
  if (cursors.length > 1 || (cursors.length === 1 && !/^[a-z0-9][a-z0-9_-]{0,179}$/.test(cursors[0]))) {
    return Response.json({ error: "Invalid catalogue cursor." }, { status: 400, headers });
  }

  try {
    const category = await getBusinessCategory("garments", { includeFields: false });
    const rows = category ? await getPublicProducts({ category: category.id, afterSlug: cursors[0] ?? null }) : [];
    const page = rows.slice(0, garmentsFeedPageSize);
    return Response.json({
      category: "garments",
      items: page.map((product) => ({
        slug: product.slug,
        name: product.name,
        sku: product.sku,
        description: product.short_description?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1200) ?? "",
        photos: product.imageUrls,
        available: publicStockCount(product.available),
        price: product.sale_price ?? product.regular_price,
        currency: product.currency,
      })),
      nextCursor: rows.length > page.length ? page.at(-1)?.slug ?? null : null,
    }, { headers });
  } catch {
    return Response.json({ error: "The Garments catalogue is temporarily unavailable." }, { status: 503, headers });
  }
}
