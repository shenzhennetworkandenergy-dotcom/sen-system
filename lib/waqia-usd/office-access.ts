import "server-only";
import { notFound } from "next/navigation";
import { shenzhenContext } from "@/lib/customers/shenzhen-server";
import { connected, workspace } from "@/lib/waqia/runtime.mjs";
import { activeProducts } from "@/lib/waqia/central";
import { readUsdPrices } from "./price-book.mjs";
import { productKey } from "./catalog.mjs";
import type { Product } from "./office-model";

export const usdOfficeEnabled = () =>
  process.env.SEN_WAQIA_USD_OFFICE === "admin-v1" && connected(process.env);

export async function usdContext() {
  if (!usdOfficeEnabled()) notFound();
  const ctx = await shenzhenContext();
  return { ...ctx, directory: workspace() };
}

export async function pricedProducts(directory: string): Promise<Product[]> {
  const { items } = await activeProducts();
  const prices = readUsdPrices(directory);
  return items
    .flatMap((p) => {
      if (("displayOnly" in p && p.displayOnly) || !p.sku || !p.name) return [];
      const entry = prices.get(p.product);
      if (!entry?.cents || !Number.isSafeInteger(entry.cents) || entry.cents < 1) return [];
      return [
        {
          id: p.id,
          product: p.product,
          sku: p.sku,
          slug: productKey(p.slug) ? p.slug : "",
          model: p.model,
          name: p.name,
          cents: entry.cents,
          revision: entry.revision,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.sku.localeCompare(b.sku, "en"),
    );
}
