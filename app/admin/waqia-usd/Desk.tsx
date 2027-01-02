"use client";

import { useState, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  customersPath,
  quotationPath,
  countries,
  countryName,
  dateLabel,
  dollars,
  maxLines,
  productUrl,
  companyPath,
  type Seller,
  type Customer,
  type Command,
  type Draft,
  type Product,
  type Item,
  type Recipient,
  type Summary,
} from "@/lib/waqia-usd/office-model";
import s from "./office.module.css";

const errors: Record<string, string> = {
  invalid: "Check the name, country and contact information. Use whole quantities from 1 to 9,999.",
  duplicate: "This email, phone or SEN profile is already in USD Customers. Select the existing customer.",
  stale: "This record has changed. Reload the page before trying again.",
  date: "Choose today or a future date in Shenzhen.",
  email: "Enter a valid email address.",
  phone: "Use 6 to 20 digits for the phone number.",
  price: "A USD price has changed or is unavailable. Reload and check the items before saving.",
  overflow: "Reduce the quantity or split this quotation.",
};
function useSave() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function save(command: Command) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/admin/waqia-usd/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      const data = await res.json();
      if (!res.ok || !data.id) throw Error(data.error);
      window.location.assign(
        (command.op === "customer" ? customersPath + "?saved=" : quotationPath + "?id=") + data.id,
      );
    } catch (e) {
      lock.current = false;
      setBusy(false);
      setError(
        (e instanceof Error && errors[e.message]) ||
          "Could not confirm the save. Check the register before retrying.",
      );
    }
  }
  return { busy, save, error };
}
type Records = { customers: Customer[]; drafts: Summary[] };
function Matches({ drafts: all }: { drafts: Summary[] }) {
  const [number, setNumber] = useState("");
  const drafts = all.filter((d) => d.number.includes(number.trim().toUpperCase()));
  return (
    <section className={s.card}>
      <h2>Saved quotations</h2>
      {!!all.length && (
        <input
          type="search"
          aria-label="Quotation number"
          placeholder="Find by quotation number"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
        />
      )}
      {!drafts.length && <p>No drafts for this selection.</p>}
      <div className={s.history}>
        {drafts.map((d) => (
          <a key={d.id} className={s.row} href={quotationPath + "?id=" + d.id}>
            <div>
              <b>{d.number}</b> · {d.title}
              <small>{dateLabel(d.day)} · Draft</small>
            </div>
            <strong>{dollars(d.total)} →</strong>
          </a>
        ))}
      </div>
    </section>
  );
}
export function Customers({
  customers,
  drafts,
  source,
  saved,
}: Records & { source: Recipient | null; saved?: string }) {
  const found = source ? customers.find((c) => c.source === source.id) : undefined;
  const [edit, setEdit] = useState<Customer | null>(null),
    [search, setSearch] = useState(""),
    [region, setRegion] = useState("");
  const { busy, save, error } = useSave();
  const initial = edit ?? (!found ? source : null);
  const filtered = customers.filter(
    (c) =>
      (!region || c.country === region) &&
      [c.name, c.company, c.email, c.phone, countryName(c.country)]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  const open = customers.find((c) => c.id === saved) ?? found;
  const importing = !edit && !found && source;
  return (
    <div className={s.desk}>
      {open && (
        <div role="status" className={s.status}>
          <b>{open.company || open.name}</b> {found ? "is already in USD Customers." : "saved."}{" "}
          <a href={quotationPath + "?customer=" + open.id}>Create USD Quotation →</a>
        </div>
      )}
      <div className={s.split}>
        <div className={s.stack}>
          <section className={s.card}>
            <div className={s.row}>
              <h2>
                Customers <span className={s.count}>{filtered.length}</span>
              </h2>
              <Link className={s.secondary} href="/admin/users?role=customer">
                Import from SEN
              </Link>
            </div>
            <div className={s.filters}>
              <input
                type="search"
                aria-label="Find USD customer"
                placeholder="Find by name, email or phone"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Filter by country"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              >
                <option value="">All countries</option>
                {countries
                  .filter((c) => customers.some((p) => p.country === c.code))
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
              </select>
            </div>
            {!filtered.length && (
              <p>
                {customers.length
                  ? "No matching customers."
                  : "Add your first customer or choose Add to Waqia USD in SEN Users."}
              </p>
            )}
            <div className={s.people}>
              {filtered.map((c) => (
                <div className={s.row} key={c.id}>
                  <div>
                    <b>{c.company || c.name}</b> <span className={s.country}>{countryName(c.country)}</span>
                    <small>{[c.company && c.name, c.email, c.phone].filter(Boolean).join(" · ")}</small>
                  </div>
                  <div className={s.actions}>
                    <button
                      type="button"
                      className={s.link}
                      onClick={() => {
                        setEdit(c);
                        document.getElementById("contact")?.scrollIntoView({ block: "center" });
                      }}
                    >
                      Edit
                    </button>
                    <a className={s.secondary} href={quotationPath + "?customer=" + c.id}>
                      Create quotation →
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <Matches drafts={drafts.filter((d) => filtered.some((c) => c.id === d.customerId))} />
        </div>
        <form
          id="contact"
          key={initial?.id ?? "add"}
          className={s.card}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const val = (key: string) => String(data.get(key) ?? "");
            save({
              op: "customer",
              id: edit?.id,
              revision: edit?.revision,
              source: importing ? importing.id : undefined,
              details: {
                company: val("company"),
                name: val("name"),
                country: val("country"),
                email: val("email"),
                phone: val("phone"),
                address: val("address"),
              },
            });
          }}
        >
          <h2>{edit ? "Edit customer" : importing ? "Import SEN customer" : "Add USD customer"}</h2>
          <p>
            {importing
              ? "Check the details and choose the country. The SEN profile stays unchanged."
              : "Enter a company or contact name and at least one way to reach them."}
          </p>
          <label>
            Company
            <input name="company" maxLength={140} defaultValue={initial?.company} />
          </label>
          <label>
            Contact name
            <input name="name" maxLength={100} defaultValue={initial?.name} />
          </label>
          <label>
            Country
            <select name="country" required defaultValue={edit?.country ?? ""}>
              <option value="">Select country</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Email
            <input name="email" type="email" maxLength={150} defaultValue={initial?.email} />
          </label>
          <label>
            Phone
            <input name="phone" type="tel" maxLength={35} defaultValue={initial?.phone} />
          </label>
          <label>
            Address (optional)
            <textarea name="address" rows={2} maxLength={300} defaultValue={edit?.address} />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className={s.actions}>
            <button className={s.primary} disabled={busy}>
              {busy ? "Saving…" : edit ? "Save changes" : importing ? "Import to USD" : "Save customer"}
            </button>
            {(edit || importing) && <a href={customersPath}>Cancel</a>}
          </div>
        </form>
      </div>
    </div>
  );
}

function Lines({ items, change }: { items: Item[]; change?: (items: Item[]) => void }) {
  return (
    <div>
      {items.map((p) => (
        <div key={p.id} className={s.item}>
          <div>
            <b>{p.name}</b>
            <small>
              {p.sku} · {dollars(p.cents)} each
              {productUrl(p.slug) && (
                <>
                  {" "}
                  ·{" "}
                  <a href={productUrl(p.slug)} target="_blank" rel="noopener noreferrer">
                    View Product ↗
                  </a>
                </>
              )}
            </small>
          </div>
          {change ? (
            <label>
              Qty
              <input
                type="number"
                aria-label={"Quantity for " + p.sku}
                min="1"
                step="1"
                max="9999"
                required
                value={p.quantity || ""}
                onChange={(e) =>
                  change(items.map((i) => (i === p ? { ...p, quantity: Number(e.target.value) } : i)))
                }
              />
            </label>
          ) : (
            <span>× {p.quantity}</span>
          )}
          <strong>{dollars(p.quantity * p.cents)}</strong>
          {change && (
            <button
              type="button"
              className={s.remove}
              aria-label={"Remove " + p.sku}
              onClick={() => change(items.filter((i) => i !== p))}
            >
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Builder({
  customers,
  drafts,
  products,
  initial,
  today,
  seller,
}: Records & { seller: Seller; products: Product[]; initial?: string; today: string }) {
  const [customerQuery, setCustomerQuery] = useState("");
  const [freight, setFreight] = useState("");
  const freightCents = Math.round(Number(freight) * 100);
  const options = customers.filter((c) =>
    [c.company, c.name, c.email, c.phone]
      .join(" ")
      .toLowerCase()
      .includes(customerQuery.trim().toLowerCase()),
  );
  const [selected, select] = useState(initial ?? ""),
    [search, filter] = useState(""),
    [items, setItems] = useState<Item[]>([]);
  const { busy, error, save } = useSave();
  const request = useRef("");
  const customer = customers.find((c) => c.id === selected);
  const matches = products.filter(
    (p) =>
      !items.some((i) => i.id === p.id) &&
      [p.sku, p.name, p.model].join(" ").toLowerCase().includes(search.toLowerCase().trim()),
  );
  const total = items.reduce((sum, p) => sum + p.cents * p.quantity, 0);
  return (
    <div className={s.desk}>
      <form
        className={s.split}
        onSubmit={(e) => {
          e.preventDefault();
          if (!customer || !items.length) return;
          request.current ||= crypto.randomUUID();
          const f = new FormData(e.currentTarget);
          save({
            op: "quote",
            sellerRevision: seller.revision,
            terms: {
              route: String(f.get("route")),
              transport: String(f.get("transport")),
              packing: String(f.get("packing")),
              freight: freightCents,
              payment: String(f.get("payment")),
              dispatch: String(f.get("dispatch")),
              exclusions: String(f.get("exclusions")),
            },
            request: request.current,
            customerId: customer.id,
            customerRevision: customer.revision,
            items: items.map(({ id, quantity, revision, cents }) => ({ id, quantity, revision, cents })),
            expiry: String(f.get("expiry")),
            note: String(f.get("note")),
          });
        }}
      >
        <div className={s.stack}>
          <section className={s.card}>
            <div className={s.row}>
              <h2>Customer</h2>
              <a href={customersPath}>+ Add USD customer</a>
            </div>
            <input
              type="search"
              placeholder="Find a company or customer"
              aria-label="Find a USD customer"
              value={customerQuery}
              onChange={(e) => {
                setCustomerQuery(e.target.value);
                select("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
            <select
              aria-label="USD customer"
              value={selected}
              onChange={(e) => select(e.target.value)}
              required
            >
              <option value="">
                {options.length
                  ? "Select a USD customer · A–Z (" + options.length + ")"
                  : "No matching customers"}
              </option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company || c.name} · {countryName(c.country)} · {c.email || c.phone}
                </option>
              ))}
            </select>
            {customer && (
              <p>
                {[customer.name, customer.address, countryName(customer.country)].filter(Boolean).join(" · ")}
              </p>
            )}
          </section>
          <section className={s.card}>
            <div className={s.row}>
              <h2>Products</h2>
              <span className={s.country}>USD price list</span>
            </div>
            <input
              type="search"
              placeholder="Search by product, model or SKU"
              aria-label="Find products"
              value={search}
              onChange={(e) => filter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
            <div className={s.results}>
              {matches.map((p) => (
                <div key={p.id} className={s.row}>
                  <div>
                    <b>{p.name}</b>
                    <small>
                      {[p.sku, p.model && p.sku !== p.model ? p.model : ""].filter(Boolean).join(" · ")}
                    </small>
                  </div>
                  <div className={s.actions}>
                    <strong>{dollars(p.cents)}</strong>
                    <button
                      className={s.secondary}
                      type="button"
                      aria-label={"Add " + p.sku}
                      disabled={items.length >= maxLines}
                      onClick={() => {
                        setItems([...items, { ...p, quantity: 1 }]);
                        filter("");
                      }}
                    >
                      + Add
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {!matches.length && (
              <p>
                {products.length === items.length && items.length
                  ? "All priced products are in this quotation."
                  : "No match with a USD price. Check the USD field in Products."}
              </p>
            )}
            {!!matches.length && <small>{matches.length} available · A–Z by product name</small>}
          </section>
          <section className={s.card}>
            <h2>
              Quotation items <span className={s.count}>{items.length}</span>
            </h2>
            <Lines items={items} change={setItems} />
            {!items.length && <p>Add products above, then set each quantity.</p>}
          </section>
          <section className={s.card}>
            <h2>Shipment &amp; commercial terms</h2>
            <div className={s.columns}>
              <label>
                Route
                <input name="route" maxLength={100} placeholder="Origin to destination" />
              </label>
              <label>
                Freight (USD)
                <input
                  type="number"
                  name="freight"
                  min="0"
                  max="99999999.99"
                  step="0.01"
                  placeholder="0.00"
                  value={freight}
                  onChange={(e) => setFreight(e.target.value)}
                />
              </label>
              <label>
                Transport
                <input name="transport" maxLength={140} />
              </label>
              <label>
                Packing
                <input name="packing" maxLength={140} />
              </label>
            </div>
            <label>
              Payment
              <input name="payment" maxLength={220} />
            </label>
            <label>
              Dispatch
              <input name="dispatch" maxLength={220} />
            </label>
            <label>
              Exclusions
              <input name="exclusions" maxLength={220} />
            </label>
          </section>
        </div>
        <aside className={s.card}>
          <Image unoptimized alt="WAQIA" width={185} height={37} src="/waqia-usd/store/waqia-company.svg" />
          <div className={s.total}>
            <span>Total (USD)</span>
            <strong>{dollars(total + freightCents)}</strong>
          </div>
          <div className={s.row}>
            <b>Quotation date</b>
            <span>{dateLabel(today)}</span>
          </div>
          <label>
            Valid through (optional)
            <input type="date" name="expiry" min={today} />
          </label>
          <label>
            Customer note (optional)
            <textarea rows={4} name="note" maxLength={650} placeholder="Enter agreed terms, if any" />
          </label>
          <div>
            <b>{seller.company}</b>
            <small>{seller.address}</small>
            <small>
              {seller.email} · {seller.phone}
            </small>
            <Signature seller={seller} />
            <a href={companyPath} target="_blank" rel="noopener">
              Company &amp; signature ↗
            </a>
          </div>
          <p>Prices are in US dollars. Saving creates a draft and leaves stock unchanged.</p>
          {error && <p role="alert">{error}</p>}
          <button
            className={s.primary}
            disabled={busy || !customer || !items.length || !Number.isSafeInteger(total) || total <= 0}
          >
            {busy ? "Saving…" : "Save draft & preview"}
          </button>
        </aside>
      </form>
      <Matches drafts={drafts.filter((d) => !selected || d.customerId === selected)} />
    </div>
  );
}
function Signature({ seller }: { seller: Seller }) {
  return (
    <div className={s.signature}>
      <b>Authorized Signature</b>
      {seller.signature ? (
        // eslint-disable-next-line @next/next/no-img-element -- private inline signature, never put data URLs in image diagnostics
        <img
          width={184}
          height={56}
          style={{ objectFit: "contain", height: "auto", maxHeight: 65 }}
          src={seller.signature}
          alt="Sales manager signature"
        />
      ) : (
        <small>{seller.name ? "No signature on file" : "No manager assigned"}</small>
      )}
      {seller.name && (
        <>
          <strong>{seller.name}</strong>
          <small>Manager Sales</small>
        </>
      )}
    </div>
  );
}
export function SavedQuote({ draft }: { draft: Draft }) {
  const c = draft.customer;
  const pdf = quotationPath + "/" + draft.id + "/pdf";
  return (
    <div className={s.desk}>
      <div className={s.toolbar}>
        <div className={s.actions}>
          <a href={customersPath}>← USD Customers</a>
          <a href={quotationPath}>New quotation</a>
        </div>
        <div className={s.actions}>
          <a className={s.secondary} href={pdf} target="_blank" rel="noopener">
            View / print PDF
          </a>
          <a className={s.primary} href={pdf + "?download=1"}>
            Download PDF ↓
          </a>
        </div>
      </div>
      <div className={s.sheet}>
        <div className={s.row}>
          <Image unoptimized alt="WAQIA" width={215} height={43} src="/waqia-usd/store/waqia-company.svg" />
          <div>
            <h2>Quotation</h2>
            <small>{draft.number} · Draft</small>
          </div>
        </div>
        <div className={s.scope}>
          <div>
            <small>Prepared for</small>
            <h2>{c.company || c.name}</h2>
            {c.company && c.name}
            <p>{[c.address, countryName(c.country)].filter(Boolean).join(", ")}</p>
            <p>{[c.email, c.phone].filter(Boolean).join(" · ")}</p>
          </div>
          <div>
            <small>Quotation date</small>
            <b>{dateLabel(draft.day)}</b>
            {draft.expiry && (
              <>
                <small>Valid through</small>
                <b>{dateLabel(draft.expiry)}</b>
              </>
            )}
          </div>
        </div>
        <Lines items={draft.items} />
        <div className={s.total}>
          <span>Total (USD)</span>
          <strong>{dollars(draft.total)}</strong>
        </div>
        {draft.note && <p style={{ whiteSpace: "pre-wrap" }}>{draft.note}</p>}
        {draft.terms && (
          <div className={s.columns}>
            <div>
              <h2>Shipment</h2>
              <b>{draft.terms.route}</b>
              <p>{draft.terms.transport}</p>
              <p>{draft.terms.packing}</p>
              <p>
                Goods {dollars(draft.total - draft.terms.freight)} · Freight {dollars(draft.terms.freight)}
              </p>
            </div>
            <div>
              <h2>Commercial terms</h2>
              {(["payment", "dispatch", "exclusions"] as const).map((key) => (
                <p key={key}>
                  <b>{key[0].toUpperCase() + key.slice(1)}</b> · {draft.terms?.[key] || "Not specified"}
                </p>
              ))}
            </div>
          </div>
        )}
        {draft.seller ? (
          <div className={s.columns}>
            <div>
              <b>{draft.seller.company}</b>
              <p style={{ whiteSpace: "pre-line" }}>{draft.seller.address}</p>
              <p>
                {draft.seller.email} · {draft.seller.phone}
              </p>
            </div>
            <Signature seller={draft.seller} />
          </div>
        ) : (
          <small>Shenzhen Waqia Trading Limited · waqia.sen.com.bd</small>
        )}
      </div>
    </div>
  );
}
