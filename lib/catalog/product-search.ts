export function publicProductSearchFilter(query: string) {
  const term = query.trim().slice(0, 80)
    .replace(/[%_(),."\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return term
    ? ["name", "sku", "model_number", "short_description"].map((field) => `${field}.ilike.%${term}%`).join(",")
    : null;
}
