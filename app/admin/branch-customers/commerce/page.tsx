import Link from "next/link";
import Image from "next/image";
import { usdOfficeEnabled } from "@/lib/waqia-usd/office-access";
import { uuid } from "@/lib/customers/shenzhen-scope";
import { publicHost } from "@/lib/waqia/runtime.mjs";

function productPage(key: string) {
  const [product, variant] = key.split(":");
  const id = variant || product;
  return uuid.test(id) ? "https://" + publicHost + "/products/" + id + "?lang=en" : "";
}
import { notFound } from "next/navigation";
import {
  catalogue,
  documentDetail,
  issuer,
  register,
  CommerceError,
  type Office,
} from "@/lib/shenzhen/commerce";
import { desk, fmt, keyOf, todaySZ, statusLabel, type Doc } from "@/lib/shenzhen/model";
import { office, products, sourceQuote } from "@/lib/shenzhen/server";
import { Actions, Editor, Settings } from "./Controls";
import s from "./desk.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "RMB documents · Shenzhen",
  referrer: "same-origin" as const,
  robots: { index: false, follow: false },
};
type Query = Record<string, string>;
function date(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    timeZone: "Asia/Shanghai",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
function Document({ doc, local }: { doc: Doc; local: boolean }) {
  const { issuer: company, buyer, lines, discount, expires, delivery, payment } = doc.data;
  const seller = doc.kind === "quote" ? doc.data.quotationCompany : undefined;
  const label = doc.kind === "quote" ? "Quotation" : doc.invoice ? "Sales invoice" : "Sales order";
  return (
    <article className={s.paper}>
      <div className={s.letter}>
        <div>
          {seller ? (
            <Image unoptimized src="/waqia-usd/store/waqia-company.svg" width={184} height={36} alt="WAQIA" />
          ) : (
            <span className={s.mark} aria-hidden="true" />
          )}
          <h2>{seller?.company || company.name || "Shenzhen office"}</h2>
          <p>{seller?.address || company.address}</p>
          {seller && (
            <p>
              {seller.email} · {seller.phone}
            </p>
          )}
        </div>
        <div>
          <small>
            {local ? "LOCAL SAMPLE · " : ""}
            {statusLabel[doc.status]}
          </small>
          <h1>{label}</h1>
          <strong>{doc.invoice || doc.number}</strong>
        </div>
      </div>
      <div className={s.details}>
        <div>
          <small>{doc.kind === "quote" ? "Quotation for" : "Bill to"}</small>
          <h2>{buyer.company || buyer.name}</h2>
          <p>{[buyer.company && buyer.name, buyer.phone, buyer.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div>
          <small>Shenzhen · CNY</small>
          <p>Created {date(doc.created)}</p>
          {doc.kind === "quote" && expires && <p>Valid through {expires}</p>}
          {doc.invoice && <p>Order {doc.number}</p>}
        </div>
      </div>
      <table className={s.table}>
        <thead>
          <tr>
            <th>#</th>
            <th>Product / SKU · {doc.invoice || doc.number}</th>
            <th>Qty</th>
            <th>Unit · CNY</th>
            <th>Amount · CNY</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.key}>
              <td>{i + 1}</td>
              <td>
                <strong>{l.name}</strong>
                <small>{l.sku}</small>
                {doc.kind === "quote" && productPage(l.key) && (
                  <a className={s.productLink} href={productPage(l.key)} target="_blank" rel="noreferrer">
                    View Product ↗
                  </a>
                )}
              </td>
              <td>{l.quantity}</td>
              <td>{fmt(l.unit)}</td>
              <td>
                <b>{fmt(l.unit ? l.unit * l.quantity : null)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={s.summary}>
        <div>
          <small>Order summary</small>
          <b>
            {lines.length} items · {lines.reduce((n, l) => n + l.quantity, 0).toLocaleString("en-US")} units
          </b>
        </div>
        <div>
          {!!discount && (
            <p>
              Subtotal {fmt(doc.total === null ? null : doc.total + discount)}
              <br />
              Discount −{fmt(discount)}
            </p>
          )}
          <strong>Total &nbsp; {fmt(doc.total)}</strong>
        </div>
      </div>
      <div className={s.terms}>
        <div>
          {payment && (
            <>
              <small>Payment terms</small>
              <p>{payment}</p>
            </>
          )}
          {delivery && (
            <>
              <small>Delivery terms</small>
              <p>{delivery}</p>
            </>
          )}
        </div>
        {company.bank && (
          <div>
            <small>RMB bank details</small>
            <p>{company.bank}</p>
          </div>
        )}
      </div>
      {seller && (
        <section className={s.sign}>
          <b>Authorized Signature</b>
          {seller.signature && (
            // eslint-disable-next-line @next/next/no-img-element -- private inline signature, never put data URLs in image diagnostics
            <img
              alt="Sales manager signature"
              width={170}
              height={52}
              style={{ height: "auto" }}
              src={seller.signature}
            />
          )}
          <strong>{seller.name}</strong>
          <small>Manager Sales</small>
        </section>
      )}
    </article>
  );
}
function Register({ ctx, q }: { ctx: Office; q: Query }) {
  const page = /^[1-9]\d{0,4}$/.test(q.page) ? Number(q.page) : 1;
  const query = q.q?.trim().slice(0, 100) || "",
    customer = q.customer || "";
  const { rows, more } = register(ctx, page, query, customer);
  const href = (n: number) => desk + "?" + new URLSearchParams({ q: query, page: String(n), customer });
  return (
    <section className={s.card}>
      <div className={s.row}>
        <h2>Quotations, sales & invoices</h2>
        <form className={s.row}>
          <input type="hidden" name="customer" value={customer} />
          <input
            name="q"
            placeholder="Customer or document number"
            defaultValue={query}
            aria-label="Search documents"
            maxLength={100}
          />
          <button>Search</button>
          {(customer || query) && <a href={desk}>Clear filters</a>}
        </form>
      </div>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Document</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Status</th>
              <th>Updated</th>
              <th>Total · CNY</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <a href={desk + "?id=" + r.id}>{r.number}</a>
                  {r.invoice && <small>{r.invoice}</small>}
                </td>
                <td>
                  <b>{r.company || r.name}</b>
                  {r.company && <small>{r.name}</small>}
                </td>
                <td>{r.items}</td>
                <td>
                  <span className={s.badge} data-state={r.status}>
                    {statusLabel[r.status]}
                  </span>
                </td>
                <td>{date(r.updated)}</td>
                <td>
                  <strong>{fmt(r.total)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No documents found. Start with a quotation or sale above.</p>}
      <div className={s.row}>
        {page > 1 && <a href={href(page - 1)}>← Previous</a>}
        {more && <a href={href(page + 1)}>Next →</a>}
      </div>
    </section>
  );
}

async function Content({ ctx, q }: { ctx: Awaited<ReturnType<typeof office>>; q: Query }) {
  if (q.settings)
    return (
      <>
        {q.saved === "1" && <p className={s.info}>Shenzhen details saved.</p>}
        <Settings {...issuer(ctx)} />
      </>
    );
  if (q.id) {
    const { doc, related } = documentDetail(ctx, q.id);
    return (
      <div className={s.preview}>
        <div className={s.tools}>
          {doc.data.origin && <p>Copied from {doc.data.origin}</p>}
          {related && <a href={desk + "?id=" + related.id}>Related document · {related.number} →</a>}
          {doc.total === null && (
            <p className={s.warn}>Current prices needed. Update RMB pricing, then edit and save the draft.</p>
          )}
          {doc.status === "draft" &&
            !doc.data.quotationCompany &&
            (!doc.data.issuer.name || !doc.data.issuer.address) && (
              <p className={s.warn}>
                Complete <a href={desk + "?settings=1"}>Document settings</a>, then edit and save the draft.
              </p>
            )}
        </div>
        <Actions doc={doc} />
        <Document doc={doc} local={ctx.local} />
      </div>
    );
  }
  if (q.new || q.edit || q.copy) {
    const copy = q.copy ? await sourceQuote(ctx, q.copy) : undefined;
    const doc = q.edit ? documentDetail(ctx, q.edit).doc : undefined;
    if (doc && doc.status !== "draft") notFound();
    const kind = doc?.kind ?? (copy ? "quote" : q.new);
    if (kind !== "quote" && kind !== "sale") notFound();
    const data = catalogue(ctx, await products());
    const customer = copy?.customer ?? doc?.data.buyer.key ?? q.customer ?? "";
    if (customer && !data.customers.some((c) => c.key === customer)) throw new CommerceError("missing");
    if (copy) {
      const keys = new Set(data.products.map(keyOf));
      const unavailable = copy.lines.flatMap((l, i) => (keys.has(l.key) ? [] : [i + 1]));
      if (unavailable.length)
        return (
          <p className={s.warn}>
            Check source lines {unavailable.join(", ")}. Exact active SKUs could not be matched. Nothing was
            copied.
          </p>
        );
    }
    return <Editor {...data} date={todaySZ()} kind={kind} doc={doc} copy={copy} customer={customer} />;
  }
  return <Register ctx={ctx} q={q} />;
}

export default async function Commerce({ searchParams }: { searchParams: Promise<Query> }) {
  const ctx = await office(),
    q = await searchParams;
  if (
    Object.values(q).some((v) => typeof v !== "string") ||
    [q.id, q.new, q.copy, q.settings, q.edit].filter(Boolean).length > 1
  )
    notFound();
  const content = await Content({ ctx, q }).catch((e) => {
    if (!(e instanceof CommerceError)) throw e;
    return (
      <p role="alert" className={s.warn}>
        {e.message === "copy"
          ? "Check the customer link and source quotation. Link the active SEN customer to Shenzhen before copying."
          : "The customer or document is unavailable."}{" "}
        <Link href="/admin/users?role=customer">SEN customers →</Link>
      </p>
    );
  });
  return (
    <main className={s.root}>
      <div className={s.frame}>
        <header className={s.header}>
          <nav>
            <a href="/admin">← SEN Admin</a>
            <a href="/admin/branch-customers">Shenzhen Customers</a>
            <a href="/admin/branch-customers/prices">RMB pricing</a>
            {usdOfficeEnabled() && <a href="/admin/waqia-usd/quotations">Create USD Quotation</a>}
            <a href={desk + "?settings=1"}>Document settings</a>
          </nav>
          <div className={s.row}>
            <div>
              <small>CHINA OFFICE · CNY {ctx.local && " / LOCAL PREVIEW"}</small>
              <h1>
                <a href={desk}>Shenzhen documents</a>
              </h1>
            </div>
            <div className={s.row}>
              <a className={s.secondary} href={desk + "?new=quote"}>
                Create RMB Quotation
              </a>
              <a className={s.primary} href={desk + "?new=sale"}>
                Create RMB Sale
              </a>
            </div>
          </div>
        </header>
        {content}
      </div>
    </main>
  );
}
