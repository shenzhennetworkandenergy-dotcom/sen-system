import { regions } from "./regions.ts";
export const customersPath = "/admin/waqia-usd/customers";
export const quotationPath = "/admin/waqia-usd/quotations";
export const issuer = "Shenzhen Waqia Trading Limited";
export const maxLines = 100;
export const dollars = (cents: number) =>
  "US$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const shanghaiDate = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
export const dateLabel = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

// ISO 3166-1 regions. Country is the only required geographic field.
export const countries = Object.entries(regions).map(([code, label]) => ({ code, label }));
export const countryName = (code: string) => countries.find((c) => c.code === code)?.label ?? "";

export type Contact = {
  name: string;
  company: string;
  email: string;
  phone: string;
  country: string;
  address: string;
};
export type Customer = Contact & { id: string; revision: number; source: string | null };
export type Product = {
  id: string;
  product: string;
  sku: string;
  name: string;
  cents: number;
  revision: number;
};
export type Item = Product & { quantity: number };
export type Draft = {
  id: string;
  number: string;
  day: string;
  expiry: string;
  customer: Customer;
  items: Item[];
  total: number;
  note: string;
};
export type Summary = Pick<Draft, "id" | "number" | "day" | "total"> & {
  customerId: string;
  title: string;
};
export type Recipient = { id: string; name: string; company: string; phone: string; email: string };
export type Command =
  | { op: "customer"; id?: string; revision?: number; source?: string; details: Contact }
  | {
      op: "quote";
      request: string;
      customerId: string;
      customerRevision: number;
      items: Pick<Item, "id" | "quantity" | "revision" | "cents">[];
      expiry: string;
      note: string;
    };
