import { calculateDocumentDiscounts } from "../documents/commercial-totals.ts";

export const QUOTATION_PAGE_SIZE = 6;

export type QuotationAmountItem = {
  quantity: number;
  target_price?: number | null;
  unit_price?: number | null;
  line_total?: number | null;
};

export type QuotationStoredTotals = {
  subtotal?: number | null;
  discount_amount?: number | null;
  tax_amount?: number | null;
  total_amount?: number | null;
};

const roundMoney = (value: number) => Math.round(value * 100) / 100;

export function paginateQuotationItems<T>(
  items: readonly T[],
  pageSize = QUOTATION_PAGE_SIZE,
): T[][] {
  if (!items.length) {
    return [[]];
  }

  return Array.from(
    { length: Math.ceil(items.length / pageSize) },
    (_, index) => items.slice(index * pageSize, (index + 1) * pageSize),
  );
}

export function resolveQuotationItemAmounts(item: QuotationAmountItem): {
  unitPrice: number;
  lineTotal: number;
} {
  const unitPrice = Number(item.unit_price ?? item.target_price ?? 0);
  const lineTotal = Number(
    item.line_total ?? unitPrice * Number(item.quantity || 0),
  );

  return {
    unitPrice: roundMoney(unitPrice),
    lineTotal: roundMoney(lineTotal),
  };
}

export function resolveQuotationTotals(
  quotation: QuotationStoredTotals,
  items: readonly QuotationAmountItem[],
): {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
} {
  const calculatedSubtotal = items.reduce(
    (sum, item) => sum + resolveQuotationItemAmounts(item).lineTotal,
    0,
  );
  const subtotal = Number(quotation.subtotal ?? calculatedSubtotal);
  const discount = Number(quotation.discount_amount ?? 0);
  const tax = Number(quotation.tax_amount ?? 0);
  const total = Number(
    quotation.total_amount ?? subtotal - discount + tax,
  );

  return {
    subtotal: roundMoney(subtotal),
    discount: roundMoney(discount),
    tax: roundMoney(tax),
    total: roundMoney(total),
  };
}

type StoredAmount = number | string | null | undefined;
type QuotationDocumentItemAmounts = {
  quantity: StoredAmount;
  unit_price: StoredAmount;
  target_price: StoredAmount;
  line_subtotal: StoredAmount;
  line_total: StoredAmount;
  discount_amount: StoredAmount;
  tax_amount: StoredAmount;
  currency: string | null;
};

export function resolveQuotationDocumentPricing<T extends QuotationDocumentItemAmounts>(
  quotation: {
    subtotal: StoredAmount;
    discount_amount: StoredAmount;
    tax_amount: StoredAmount;
    total_amount: StoredAmount;
    currency: string | null;
  },
  rawItems: readonly T[],
) {
  const number = (value: StoredAmount) => Number(value ?? 0) || 0;
  const items = rawItems.map((item) => {
    const quantity = number(item.quantity);
    const unitPrice = number(item.unit_price ?? item.target_price);
    const lineSubtotal = item.line_subtotal == null ? quantity * unitPrice : number(item.line_subtotal);
    const lineTotal = item.line_total == null
      ? Math.max(lineSubtotal - number(item.discount_amount) + number(item.tax_amount), 0)
      : number(item.line_total);
    return { ...item, quantity, unitPrice, lineSubtotal, lineTotal };
  });

  const currency = quotation.currency ?? items[0]?.currency ?? "BDT";
  const discounts = calculateDocumentDiscounts(items, quotation.discount_amount);
  const totalTax = items.reduce((sum, item) => sum + Math.max(0, number(item.tax_amount)), 0)
    + Math.max(0, number(quotation.tax_amount));
  // Older quotations can have default zero totals even when their items are priced.
  const subtotal = number(quotation.subtotal) || items.reduce((sum, item) => sum + item.lineSubtotal, 0);
  const total = number(quotation.total_amount) || Math.max(subtotal - discounts.totalDiscount + totalTax, 0);
  return { items, currency, discounts, totalTax, subtotal, total };
}
