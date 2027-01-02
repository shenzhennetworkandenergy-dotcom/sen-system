"use client";
import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  desk,
  errors,
  fmt,
  keyOf,
  type Command,
  type Doc,
  type Entry,
  type Contact,
  type Operation,
  type Issuer,
  type Copy,
} from "@/lib/shenzhen/model";
import s from "./desk.module.css";

// Require an active submit handler before enabling any sensitive inputs.
const subscribe = () => () => {};
function useSave() {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pending = useRef(false);
  const attempt = useRef({ json: "", request: "" });
  async function submit(fields: Omit<Command, "request">) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const json = JSON.stringify(fields);
      if (attempt.current.json !== json) attempt.current = { json, request: crypto.randomUUID() };
      const response = await fetch(desk + "/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, request: attempt.current.request }),
      });
      const result = await response.json();
      if (response.ok) {
        window.location.assign(desk + (result.id ? "?id=" + result.id : "?settings=1&saved=1"));
        return;
      }
      setError(errors[result.error] || errors.unavailable);
    } catch {
      setError(errors.unavailable);
    }
    pending.current = false;
    setBusy(false);
  }
  return {
    submit,
    busy: busy || !ready,
    notice: error && (
      <p className={s.warn} role="alert">
        {error}
      </p>
    ),
  };
}
export function Settings({ info, version }: { info: Issuer; version: number }) {
  const { submit, busy, notice } = useSave();
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    submit({
      op: "settings",
      revision: version,
      issuer: { name: String(d.get("name")), address: String(d.get("address")), bank: String(d.get("bank")) },
    });
  }
  return (
    <form method="post" onSubmit={save}>
      <fieldset disabled={busy} className={s.card}>
        <h2>Shenzhen document settings</h2>
        <p>
          Use confirmed details for the Shenzhen office. Saved documents keep their original details. Save a
          draft again to refresh it.
        </p>
        <label>
          Company name
          <input name="name" defaultValue={info.name} required maxLength={100} />
        </label>
        <label>
          Office address
          <textarea name="address" defaultValue={info.address} required maxLength={240} />
        </label>
        <label>
          RMB bank details · optional
          <textarea rows={4} name="bank" defaultValue={info.bank} maxLength={400} />
        </label>
        {notice}
        <button disabled={busy}>Save Shenzhen details</button>
      </fieldset>
    </form>
  );
}

export function Actions({ doc }: { doc: Doc }) {
  const { busy, notice, submit } = useSave();
  const [pending, setPending] = useState<Operation>();
  const actions: Partial<Record<Operation, [string, string]>> = {};
  if (doc.status === "draft") {
    if (doc.kind === "quote")
      actions.issue = ["Issue quotation", "Lock this quotation for issue? No message will be sent."];
    else
      actions.confirm = ["Confirm sale", "Reserve the listed quantities in Shenzhen and create an invoice?"];
  }
  if (doc.status === "issued")
    actions.accept = ["Record acceptance", "Has the customer accepted this quotation?"];
  if (doc.status === "accepted")
    actions.convert = [
      "Convert to Sale",
      "Create one sale and invoice, and reserve the listed quantities in Shenzhen?",
    ];
  if (doc.status === "reserved")
    actions.deliver = [
      "Record delivery",
      "Confirm delivery of every listed unit? This deducts the reserved stock once.",
    ];
  if (["draft", "issued", "accepted", "reserved"].includes(doc.status))
    actions.cancel = [
      "Cancel " + (doc.kind === "quote" ? "quotation" : "sale"),
      "Cancel this document? Any reserved stock will be released. This cannot be undone.",
    ];
  return (
    <div className={s.tools}>
      <div className={s.row}>
        {doc.status === "draft" && (
          <a className={s.secondary} href={desk + "?edit=" + doc.id}>
            Edit draft
          </a>
        )}
        <button
          className={s.secondary}
          onClick={() => {
            document.title = doc.invoice || doc.number;
            window.print();
          }}
        >
          Print / Save PDF
        </button>
        {(Object.keys(actions) as Operation[]).map((k) => (
          <button
            key={k}
            className={k === "cancel" ? s.danger : undefined}
            onClick={() => setPending(k)}
            disabled={busy || ((k === "issue" || k === "confirm") && !doc.total)}
          >
            {actions[k]![0]}
          </button>
        ))}
      </div>
      {pending && (
        <div className={s.confirm}>
          <strong>{actions[pending]![1]}</strong>
          <div className={s.row}>
            <button className={s.secondary} onClick={() => setPending(undefined)} disabled={busy}>
              Go back
            </button>
            <button
              onClick={() => submit({ op: pending, id: doc.id, revision: doc.revision })}
              disabled={busy}
            >
              Yes, continue
            </button>
          </div>
        </div>
      )}
      {notice}
    </div>
  );
}

type Props = {
  products: Entry[];
  customers: Contact[];
  kind: "quote" | "sale";
  customer: string;
  date: string;
  doc?: Doc;
  copy?: Copy;
};
export function Editor({ products, customers, kind, customer, date, doc, copy }: Props) {
  const { busy, notice, submit } = useSave();
  const [who, setWho] = useState(customer);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState(() =>
    (doc?.data.lines ?? copy?.lines ?? []).map((l) => ({ key: l.key, quantity: String(l.quantity) })),
  );
  const [discount, setDiscount] = useState(String((doc?.data.discount ?? 0) / 100));
  const selected = customers.find((c) => c.key === who);
  const available = customers.filter(
    (c) =>
      c.key === who ||
      [c.name, c.company, c.phone, c.email].join(" ").toLowerCase().includes(filter.toLowerCase()),
  );
  if (kind === "quote")
    available.sort(
      (a, b) =>
        (a.company || a.name).localeCompare(b.company || b.name, "en", { sensitivity: "base" }) ||
        a.name.localeCompare(b.name, "en"),
    );
  const byKey = new Map(products.map((p) => [keyOf(p), p]));
  const used = new Set(rows.map((l) => l.key));
  const matches = products.filter(
    (p) =>
      [p.sku, p.name, p.model].join(" ").toLowerCase().includes(search.trim().toLowerCase()) &&
      !used.has(keyOf(p)),
  );
  if (kind === "quote")
    matches.sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.sku.localeCompare(b.sku, "en"),
    );
  const lines = rows.map((r) => ({ ...r, product: byKey.get(r.key) }));
  const missing = lines.filter((l) => !l.product?.unit).length;
  const total = lines.reduce((v, l) => v + (l.product?.unit ?? 0) * Number(l.quantity), 0);
  const qty = lines.reduce((v, l) => v + Number(l.quantity), 0);
  const less = Math.round(Number(discount) * 100);
  const changed = doc?.data.lines.some((l) => l.unit !== byKey.get(l.key)?.unit);
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    submit({
      op: "save",
      kind,
      id: doc?.id,
      original: copy?.id,
      revision: doc?.revision ?? 0,
      customer: who,
      lines: lines.map((l) => ({ key: l.key, quantity: Number(l.quantity), unit: l.product?.unit ?? null })),
      payment: String(d.get("payment")),
      delivery: String(d.get("delivery")),
      expires: String(d.get("expires") || ""),
      discount: less,
    });
  }
  const quote = kind === "quote";
  return (
    <form method="post" onSubmit={save}>
      <fieldset disabled={busy} className={s.editor}>
        <div className={s.stack}>
          <section className={s.card}>
            <div className={s.row}>
              <h2>{doc ? "Edit " + doc.number : quote ? "Create RMB Quotation" : "Create RMB Sale"}</h2>
              <span className={s.badge}>Shenzhen warehouse</span>
            </div>
            {copy && (
              <p className={s.info}>
                Copied {copy.lines.length} lines from {copy.reference}. Only SKUs and quantities carry over.
                Check current CNY prices before saving.
              </p>
            )}
            {!copy && !doc && !customer && (
              <input
                type="search"
                aria-label="Find a customer"
                placeholder="Search customer, phone or email"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            )}
            <label>
              Customer
              <select
                required
                value={who}
                disabled={!!(copy || doc)}
                onChange={(e) => setWho(e.target.value)}
              >
                <option value="">Choose a Shenzhen customer</option>
                {available.map((c) => (
                  <option value={c.key} key={c.key}>
                    {c.company ? c.company + " · " : ""}
                    {c.name} {c.key.startsWith("stock:") ? " · Web" : ""}
                  </option>
                ))}
              </select>
            </label>
            {selected ? (
              <p>{[selected.name, selected.phone, selected.email].filter(Boolean).join(" · ")}</p>
            ) : (
              <a href="/admin/branch-customers?new=1">Add or link a Shenzhen customer →</a>
            )}
          </section>
          <section className={s.card}>
            <div className={s.row}>
              <h2>Items · {rows.length} / 100</h2>
              <a href="/admin/branch-customers/prices" target="_blank" rel="noreferrer">
                RMB pricing ↗
              </a>
            </div>
            {rows.length < 100 && (
              <>
                <input
                  type="search"
                  aria-label="Find a product"
                  placeholder="Search product name, SKU or model"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <div className={s.picker}>
                  {(quote ? matches : matches.slice(0, search ? 30 : 4)).map((p) => (
                    <button
                      type="button"
                      key={keyOf(p)}
                      onClick={() => {
                        setRows([...rows, { key: keyOf(p), quantity: "1" }]);
                        setSearch("");
                      }}
                    >
                      <span>
                        <strong>{p.name}</strong>
                        <small>
                          {p.sku} · {p.onHand - p.reserved} free
                        </small>
                      </span>
                      <b>{fmt(p.unit)} ＋</b>
                    </button>
                  ))}
                  {!matches.length && <p>No more matching items</p>}
                </div>
              </>
            )}
            {changed && (
              <p className={s.warn}>
                Prices have changed. Saving will use the current Shenzhen prices shown here.
              </p>
            )}
            {missing > 0 && (
              <p className={s.warn}>
                {missing} items need a current, published RMB price. You can save a draft.
              </p>
            )}
            {lines.map(({ key, product: p, quantity }, i) => (
              <div className={s.line} key={key}>
                <span>
                  <strong>
                    {i + 1}. {p?.name ?? "Unavailable SKU"}
                  </strong>
                  <small>
                    {p?.sku} · {fmt(p?.unit ?? null)} each
                  </small>
                  {p && (
                    <small className={Number(quantity) > p.onHand - p.reserved ? s.short : ""}>
                      {p.onHand} on hand · {p.reserved} reserved · {p.onHand - p.reserved} free
                    </small>
                  )}
                </span>
                <input
                  type="number"
                  aria-label={"Quantity " + (i + 1)}
                  required
                  min="1"
                  max="100000"
                  value={quantity}
                  onChange={(e) =>
                    setRows(rows.map((r) => (r.key === key ? { ...r, quantity: e.target.value } : r)))
                  }
                />
                <b>{fmt(p?.unit ? p.unit * Number(quantity) : null)}</b>
                <button
                  type="button"
                  className={s.danger}
                  aria-label={"Remove " + (i + 1)}
                  onClick={() => setRows(rows.filter((r) => r.key !== key))}
                >
                  ×
                </button>
              </div>
            ))}
          </section>
        </div>
        <aside className={s.card}>
          <h2>Terms & total</h2>
          {quote && (
            <label>
              Valid through · Shenzhen
              <input
                type="date"
                name="expires"
                min={date}
                required
                defaultValue={
                  doc?.data.expires || new Date(Date.parse(date) + 7 * 86400000).toISOString().slice(0, 10)
                }
              />
            </label>
          )}
          <label>
            Payment terms
            <textarea name="payment" maxLength={400} defaultValue={doc?.data.payment} />
          </label>
          <label>
            Delivery terms
            <textarea name="delivery" maxLength={400} defaultValue={doc?.data.delivery} />
          </label>
          <label>
            Discount (CNY)
            <input
              type="number"
              min="0"
              step="0.01"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </label>
          <div className={s.total}>
            <small>{qty} units · CNY</small>
            <strong>{fmt(missing ? null : total - less)}</strong>
          </div>
          <p>Saving a draft leaves stock unchanged.</p>
          {notice}
          <button type="submit" disabled={busy || !selected || !rows.length || lines.some((l) => !l.product)}>
            {busy ? "Saving…" : "Save draft"}
          </button>
        </aside>
      </fieldset>
    </form>
  );
}
