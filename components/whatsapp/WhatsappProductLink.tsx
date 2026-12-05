"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { publicProductUrl } from "@/lib/catalog/product-url";
import type { WhatsappContact } from "@/lib/whatsapp/directory";
import styles from "./company-whatsapp.module.css";

type Product = { id: string; name: string; slug: string; sku: string; category: string };
type SearchResult = { query: string; products?: Product[]; error?: string };
type SendResult = { accepted?: boolean; error?: string; code?: string };

export function WhatsappProductLink({ contact, ready, canReply, onClose }: {
  contact: WhatsappContact;
  ready: boolean;
  canReply: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const titleId = useId();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState<SearchResult | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const query = input.trim();
  const suggestions = search?.query === query ? search : null;
  const locked = Boolean(result?.accepted || result?.code === "unknown");
  const windowOpen = canReply && result?.code !== "window";
  const name = [contact.display_name, contact.company_name].filter(Boolean).join(" · ");
  const url = product && publicProductUrl(product.slug);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    searchField.current?.focus();
  }, []);

  useEffect(() => {
    if (!query || product) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/products/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Search unavailable");
        const { products } = await response.json() as { products: Product[] };
        if (!controller.signal.aborted) setSearch({ query, products });
      } catch {
        if (!controller.signal.aborted) setSearch({ query, error: "Could not search products. Try again." });
      }
    }, 140);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, product]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product || !ready || !windowOpen || locked || busy.current) return;
    busy.current = true;
    setSending(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/whatsapp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "product_link", requestId: crypto.randomUUID(), to: contact.recipient, productId: product.id, slug: product.slug }),
      });
      const data = await response.json() as SendResult;
      setResult(response.ok && data.accepted ? { accepted: true } : {
        error: data.error ?? "Could not confirm sending. Check WhatsApp before trying again.", code: data.code ?? "unknown",
      });
      if (data.code === "product") setProduct(null);
    } catch {
      setResult({ error: "The connection was interrupted. Check WhatsApp before trying again.", code: "unknown" });
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}
    onCancel={(event) => { event.stopPropagation(); if (busy.current) event.preventDefault(); }}
    onClose={(event) => { event.stopPropagation(); onClose(); }}>
    <div className={styles.heading}>
      <div><h2 id={titleId}>Send a product link</h2><p>To {name ? `${name} · ` : ""}+{contact.recipient}</p></div>
      <button type="button" className={styles.close} onClick={() => dialog.current?.close()} disabled={sending} aria-label="Close product link">×</button>
    </div>
    <form className={styles.form} onSubmit={send}>
      <div className={styles.fields}><label>Search products, SKU or model
        <input ref={searchField} value={input} maxLength={80} autoComplete="off" disabled={sending || locked}
          onChange={(event) => {
            const value = event.target.value;
            if (value.trim() !== query || product) setSearch(null);
            setInput(value);
            setProduct(null);
          }} />
      </label></div>
      {!product && query && (!suggestions ? <p className={styles.note} role="status">Finding matching products…</p>
        : suggestions.error ? <p role="alert" className={styles.error}>{suggestions.error}</p>
          : suggestions.products?.length ? <ul className={styles.inboxMessages} aria-label="Matching products">
            {suggestions.products.map((match) => <li key={match.id}>
              <button type="button" className={styles.directoryEntry} onClick={() => {
                setProduct(match); setInput(match.name); if (result?.code === "product") setResult(null);
              }}><strong>{match.name}</strong><span>{match.sku} · {match.category}</span></button>
            </li>)}
          </ul> : <p className={styles.note} role="status">No matching products. Try another name, SKU or model.</p>)}
      {url && <div className={styles.preview}>
        <strong>Product link</strong>
        <p><a className="underline" href={url} target="_blank" rel="noopener noreferrer">{url}</a></p>
      </div>}
      {!ready ? <p className={styles.note}>WhatsApp sending is unavailable.</p>
        : !windowOpen && !result?.error && <p className={styles.note}>Ask the customer to message SEN on WhatsApp to open the 24-hour reply window.</p>}
      {result?.error && <p className={styles.error} role="alert">{result.error}</p>}
      {result?.accepted && <p className={styles.success} role="status">Product link accepted by WhatsApp.</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={() => dialog.current?.close()} disabled={sending}>Close</button>
        <button type="submit" className={styles.primary} disabled={!product || !ready || !windowOpen || sending || locked}>{sending ? "Sending…" : "Send"}</button>
      </div>
    </form>
  </dialog>;
}
