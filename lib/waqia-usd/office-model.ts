import { regions } from "./regions.ts";
export const customersPath = "/admin/waqia-usd/customers";
export const quotationPath = "/admin/waqia-usd/quotations";
export const issuer = "Shenzhen Waqia Trading Limited Company";
export const companyPath = "/admin/website/waqia-company";
export type Employee = { id: string; name: string };
export type Company = { address: string; email: string; phone: string; manager: string; revision: number };
export type Seller = Company & { company: string; name: string; signature: string };
export type Terms = {
  route: string;
  transport: string;
  packing: string;
  freight: number;
  payment: string;
  dispatch: string;
  exclusions: string;
};
export const blankTerms: Terms = {
  route: "",
  transport: "",
  packing: "",
  freight: 0,
  payment: "",
  dispatch: "",
  exclusions: "",
};
export const productUrl = (slug?: string) =>
  slug && /^[a-z0-9][a-z0-9_-]{0,179}$/.test(slug) ? "https://waqia.sen.com.bd/#product/" + slug : "";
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
  model?: string;
  slug?: string;
  thumbnail?: string;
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
  terms?: Terms;
  seller?: Seller;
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
      terms?: Terms;
      sellerRevision?: number;
      request: string;
      customerId: string;
      customerRevision: number;
      items: Pick<Item, "id" | "quantity" | "revision" | "cents">[];
      expiry: string;
      note: string;
    };
