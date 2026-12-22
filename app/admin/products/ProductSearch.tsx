"use client";

import { DirectorySearch } from "@/components/dashboard/DirectorySearch";
import type { ProductSuggestion } from "@/lib/inventory/product-suggestions";

export function ProductSearch({ initialValue }: { initialValue: string }) {
  return <DirectorySearch<ProductSuggestion> resource="products" initialValue={initialValue} placeholder="Name, SKU, model or brand">
    {product => <>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="block text-sm font-bold leading-5 text-blue-950">{product.name}</span>
        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs leading-4 text-slate-600">
          {product.brand && !product.name.toLowerCase().includes(product.brand.toLowerCase()) && <span>Brand · {product.brand}</span>}
          <span>SKU · {product.sku}</span>
          {product.model_number && <span>Model · {product.model_number}</span>}
        </span>
      </span>
      <span className={product.status === "active"
        ? "rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800"
        : "rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700"}>
        {product.status === "active" ? "Active" : "Draft"}
      </span>
    </>}
  </DirectorySearch>;
}
