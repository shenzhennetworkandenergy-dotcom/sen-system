export type CartOption = {
  product_id: string;
  variation_id: string | null;
  name: string;
  configuration: string | null;
  sku: string;
  price: number;
  available: number;
  existing: number;
};
export type OrderLine = Pick<CartOption, "product_id" | "variation_id" | "price" | "existing"> & { quantity: number };

export function isOrderId(id: unknown): id is string {
  return typeof id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
}

export function orderCartPath(id: unknown) {
  return isOrderId(id) ? "/cart?order=" + id : null;
}

export function orderIdFromPath(path: unknown) {
  if (typeof path !== "string" || !path.startsWith("/cart?order=")) return null;
  const id = path.slice("/cart?order=".length);
  return isOrderId(id) ? id : null;
}

export function validOrderLines(lines: unknown): lines is OrderLine[] {
  if (!Array.isArray(lines) || !lines.length || lines.length > 25) return false;
  const seen = new Set<string>();
  return lines.every(line => {
    if (!line || !isOrderId(line.product_id) || !(line.variation_id === null || isOrderId(line.variation_id))
      || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99
      || !Number.isInteger(line.existing) || line.existing < 0 || line.existing > 99
      || !Number.isFinite(line.price) || line.price <= 0) return false;
    const key = line.product_id + "/" + line.variation_id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function matchesPreparedItems(selection: unknown, ids: string[], items: {
  id: string; quantity: number; lineTotal: number;
}[]) {
  return validOrderLines(selection) && selection.length === ids.length && selection.every((line, i) => {
    const item = items.find(row => row.id === ids[i]);
    return item && item.quantity === line.quantity &&
      Math.round(item.lineTotal * 100) === Math.round(line.price * 100) * line.quantity;
  });
}
