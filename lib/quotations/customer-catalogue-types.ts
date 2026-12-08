export type QuotationCatalogueItem = {
  productId: string;
  variationId: string | null;
  name: string;
  sku: string;
  currency: string;
  unitPrice: number;
};

export const maximumCatalogueQuotationLines = 100;
export const maximumCatalogueQuotationQuantity = 1_000_000;

export const catalogueItemKey = (item: Pick<QuotationCatalogueItem, "productId" | "variationId">) =>
  item.variationId ?? item.productId;
