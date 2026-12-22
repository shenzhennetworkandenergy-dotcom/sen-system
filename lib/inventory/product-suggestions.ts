export type ProductSuggestion = {
  id: string;
  name: string;
  sku: string;
  model_number: string | null;
  status: string;
  brand: string | null;
};

export function productSearchPattern(value: string) {
  const text = value.trim().slice(0, 80).replaceAll("*", " ").trim();
  return text ? "%" + text.replace(/[\\%_]/g, "\\$&") + "%" : "";
}

const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function productSuggestions(matches: ProductSuggestion[]) {
  matches.sort((a, b) => byName.compare(a.name, b.name) || byName.compare(a.sku, b.sku) || a.id.localeCompare(b.id));
  return {
    total: matches.length,
    products: matches.slice(0, 20).map(({ id, name, sku, model_number, status, brand }) => ({ id, name, sku, model_number, status, brand })),
  };
}
