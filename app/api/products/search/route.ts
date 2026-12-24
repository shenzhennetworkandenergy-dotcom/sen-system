import {brandRequest,category} from "@/lib/attara/access";
import { NextResponse } from "next/server";

import { publicProductSearchFilter } from "@/lib/catalog/product-search";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() ?? "";
  const browse = searchParams.get("browse") === "1";
  const filter = publicProductSearchFilter(query);
  if ((!query && !browse) || (query && !filter)) return NextResponse.json({ products: [] });

  const pageSize = 12;
  const offset = Number(searchParams.get("offset") ?? "0");
  if (browse && (!Number.isSafeInteger(offset) || offset < 0)) {
    return NextResponse.json({ products: [] }, { status: 400 });
  }
  let products = createSupabaseAdminClient()
    .from("products")
    .select("id,name,slug,sku,model_number,business_categories!products_business_category_id_fkey(name,slug)")
    .eq("status", "active")
    .eq("public_catalogue_visible", true)
    .order("featured", { ascending: false })
    .order("name")
    .order("id");
  if(await brandRequest()) products=products.eq("business_category_id",(await category()).id);
  if (filter) products = products.or(filter);
  const { data, error } = await (browse ? products.range(offset, offset + pageSize) : products.limit(8));

  if (error) {
    console.error("Public product suggestion search failed", {
      code: error.code,
      message: error.message,
    });
    return NextResponse.json({ products: [] }, { status: 500 });
  }

  return NextResponse.json({
    products: (data ?? []).slice(0, browse ? pageSize : undefined).map((product) => {
      const category = Array.isArray(product.business_categories) ? product.business_categories[0] : product.business_categories;
      return {
        id: product.id,
        name: product.name,
        slug: product.slug,
        sku: product.sku,
        category: category?.name ?? "Products",
        categorySlug: category?.slug ?? null,
      };
    }),
    ...(browse ? { hasMore: (data?.length ?? 0) > pageSize } : {}),
  });
}
