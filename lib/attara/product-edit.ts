import { moneyFromForm, wholeNumberFromForm } from '@/lib/validation/numbers';
import { sanitizeProductHtml } from '@/lib/inventory/html';
import { requiredText, optionalText } from '@/lib/inventory/validation';

export const productId = (value: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

type Balance = { available: number; warehouse_id: string; location_id: string | null; variation_id: string | null };
type StockModel = {
  product_type: string; manage_stock: boolean; serial_tracking_required: boolean; batch_tracking_enabled: boolean;
  inventory_balances: Balance[];
};

export function brandStock(product: StockModel) {
  const balances = product.inventory_balances;
  const editable = product.product_type === 'simple' && product.manage_stock && !product.serial_tracking_required
    && !product.batch_tracking_enabled && balances.every(b => !b.location_id && !b.variation_id && Number.isInteger(Number(b.available)));
  return {
    available: balances.reduce((sum,b) => sum + Number(b.available), 0),
    balances: editable ? balances.map(b => ({ warehouse_id: b.warehouse_id, available: Number(b.available) })) : null,
  };
}

// Only the panel's editable fields are passed to the database. Omitted copy
// retains its original rich text. Cleared prices represent price on request.
export function productEdit(form: FormData) {
  const id = requiredText(form, 'id', 36);
  const version = requiredText(form, 'updated_at', 50);
  if (!productId(id) || !Number.isFinite(Date.parse(version))) throw Error('Reopen the product and try again.');
  if (!form.has('regular_price') || !form.has('sale_price')) throw Error('Check both prices.');
  const regular = moneyFromForm(form, 'regular_price', 'Regular price');
  const sale = moneyFromForm(form, 'sale_price', 'Sale price');
  if (regular !== null && sale !== null && sale > regular) throw Error('Sale price cannot exceed the regular price.');
  if (Math.max(regular ?? 0, sale ?? 0) > 99999999999999.99) throw Error('Price is too large.');

  const copy: Record<string, string | null> = {};
  for (const key of ['short_description', 'description']) {
    if (!form.has(key)) continue;
    const text = optionalText(form, key, key === 'description' ? 20000 : 4000);
    copy[key] = sanitizeProductHtml(text?.replace(/\r?\n/g, '<br>') ?? null);
  }
  const stock = form.has('available');
  const warehouse = stock ? requiredText(form, 'warehouse_id', 36) : null;
  if (warehouse !== null && !productId(warehouse)) throw Error('Select a warehouse.');
  const units = { required: true, maximum: 999999999 };
  return {
    item_id: id, expected_version: version, item_name: requiredText(form, 'name'),
    regular, sale, copy_changes: copy, warehouse,
    expected_units: stock ? wholeNumberFromForm(form, 'expected_available', 'Previous stock', units) : null,
    available_units: stock ? wholeNumberFromForm(form, 'available', 'Available stock', units) : null,
  };
}
