export const desk = "/admin/branch-customers/commerce";
export const fmt = (fen: number | null) =>
  fen === null
    ? "Price needed"
    : "¥" + (fen / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const keyOf = (p: { product: string; variant: string }) => p.product + ":" + p.variant;
export const todaySZ = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export type Product = { product: string; variant: string; sku: string; name: string; model: string };
export type Entry = Product & { unit: number | null; onHand: number; reserved: number; expires: string };
export type Contact = { key: string; name: string; company: string; email: string; phone: string };
export type Line = { key: string; sku: string; name: string; unit: number | null; quantity: number };
export type Issuer = { name: string; address: string; bank: string };
export type Snapshot = {
  quotationCompany?: {
    company: string;
    address: string;
    email: string;
    phone: string;
    name: string;
    signature: string;
  };
  buyer: Contact;
  lines: Line[];
  discount: number;
  payment: string;
  delivery: string;
  expires: string;
  issuer: Issuer;
  origin: string;
};
export type Doc = {
  id: string;
  number: string;
  kind: "quote" | "sale";
  status: "draft" | "issued" | "accepted" | "converted" | "reserved" | "delivered" | "cancelled";
  source: string | null;
  invoice: string | null;
  original: string | null;
  total: number | null;
  revision: number;
  created: string;
  updated: string;
  data: Snapshot;
};
export type Copy = {
  id: string;
  reference: string;
  customer: string;
  lines: { key: string; quantity: number }[];
};
export type Operation =
  | "save"
  | "issue"
  | "accept"
  | "convert"
  | "confirm"
  | "deliver"
  | "cancel"
  | "settings";
export type Command = {
  request: string;
  op: Operation;
  id?: string;
  revision: number;
  kind?: "quote" | "sale";
  customer?: string;
  lines?: { key: string; quantity: number; unit: number | null }[];
  discount?: number;
  payment?: string;
  delivery?: string;
  expires?: string;
  issuer?: Issuer;
  original?: string;
};
export const statusLabel = {
  draft: "Draft",
  issued: "Issued",
  accepted: "Accepted",
  converted: "Converted",
  reserved: "Stock reserved",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
export const errors: Record<string, string> = {
  invalid: "Check the customer, quantities, discount and terms. Use 1–100 distinct items.",
  missing: "A selected product or customer is no longer available.",
  stale: "The record or price changed. Reload and review before continuing.",
  price: "Some RMB prices are missing, hidden, expired or changed. Review the draft and the RMB price book.",
  stock: "Not enough free Shenzhen stock. No inventory was changed.",
  date: "Check the validity date. Expired quotations cannot be issued or converted.",
  issuer: "Complete the Shenzhen company name and address in Document settings.",
  copy: "Check the customer's Shenzhen link and the source quotation items.",
  unavailable: "Unable to verify this change. Check the register before trying again.",
};
