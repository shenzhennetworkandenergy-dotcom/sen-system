import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { publicProductSearchFilter } from "@/lib/catalog/product-search";
import { checkoutUnitPriceCents } from "@/lib/orders/eps-product-checkout";
import type { QuotationCatalogueItem } from "@/lib/quotations/customer-catalogue-types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const { profile } = await getCurrentProfile();
  if (!profile || profile.status !== "active" || !["customer", "admin"].includes(profile.role)) {
    return NextResponse.json({ items: [] }, { status: 403 });
  }
  const term = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  const filter = publicProductSearchFilter(term);
  if (term && !filter) return NextResponse.json({ items: [] });
  let query = createSupabaseAdminClient().from("products")
    .select("id,name,sku,currency,product_type,regular_price,sale_price,product_variations(id,sku,combination_key,sale_price,regular_price,status)")
    .eq("status", "active").eq("public_catalogue_visible", true).is("archived_at", null)
    .order("featured", { ascending: false }).order("name").limit(15);
  if (filter) query = query.or(filter);
  const { data, error } = await query;
  if (error) return NextResponse.json({ items: [] }, { status: 500 });

  const items: QuotationCatalogueItem[] = [];
  for (const product of data ?? []) {
    if (product.product_type === "variable") {
      for (const option of product.product_variations ?? []) {
        const price = checkoutUnitPriceCents(option.sale_price ?? option.regular_price);
        if (option.status === "active" && price !== null) {
          items.push({ productId: product.id, variationId: option.id, name: product.name + " · " + option.combination_key,
            sku: option.sku, currency: product.currency, unitPrice: price / 100 });
        }
      }
    } else {
      const price = checkoutUnitPriceCents(product.sale_price ?? product.regular_price);
      if (price !== null) items.push({ productId: product.id, variationId: null, name: product.name,
        sku: product.sku, currency: product.currency, unitPrice: price / 100 });
    }
  }
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
