"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

type Suggestion = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  category: string;
};

type SearchPage = { products: Suggestion[]; hasMore?: boolean };
type SearchResults = SearchPage & { term: string; offset: number; failed?: boolean };

async function fetchProducts(term: string, offset: number, signal: AbortSignal): Promise<SearchPage> {
  const params = new URLSearchParams({ browse: "1", q: term, offset: String(offset) });
  const response = await fetch("/api/products/search?" + params, { signal });
  if (!response.ok) throw new Error("Product search unavailable");
  return response.json();
}

export function ProductSearch({
  compact = false,
  className = "",
  defaultValue = "",
  bengali = false,
}: {
  compact?: boolean;
  className?: string;
  defaultValue?: string;
  bengali?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [moreState, setMoreState] = useState<"idle" | "loading" | "failed">("idle");
  const [activeIndex, setActiveIndex] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const paging = useRef<AbortController | null>(null);
  const listId = useId();
  const term = query.trim();
  const current = results?.term === term ? results : null;
  const products = current?.products ?? [];
  const activeProduct = open ? products[activeIndex] : undefined;
  const activeId = activeProduct ? listId + "-" + activeProduct.id : undefined;
  const catalogueHref = term ? "/products?q=" + encodeURIComponent(term) : "/products";

  const close = useCallback(() => {
    paging.current?.abort();
    setMoreState("idle");
    setActiveIndex(-1);
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        close();
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [close, open]);

  useEffect(() => {
    if (!open) return;
    const resize = () => {
      const node = root.current;
      if (!node) return;
      const viewport = window.visualViewport;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const space = Math.max(64, bottom - node.getBoundingClientRect().bottom - 16);
      node.style.setProperty("--search-results-height", space + "px");
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", resize, true);
    window.visualViewport?.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("scroll", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", resize, true);
      window.visualViewport?.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("scroll", resize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const page = await fetchProducts(term, 0, controller.signal);
        if (!controller.signal.aborted) setResults({ ...page, term, offset: page.products.length });
      } catch {
        if (!controller.signal.aborted) setResults({ term, offset: 0, products: [], failed: true });
      }
    }, term ? 140 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      paging.current?.abort();
    };
  }, [open, term]);

  useEffect(() => {
    if (!activeId) return;
    document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  function show() {
    if (!open) {
      setResults(null);
      setOpen(true);
    }
  }

  async function loadMore() {
    if (!current?.hasMore || moreState === "loading") return;
    const controller = new AbortController();
    paging.current = controller;
    setMoreState("loading");
    try {
      const page = await fetchProducts(term, current.offset, controller.signal);
      if (controller.signal.aborted) return;
      const existingIds = new Set(current.products.map((product) => product.id));
      setResults({
        term,
        products: [...current.products, ...page.products.filter((product) => !existingIds.has(product.id))],
        offset: current.offset + page.products.length,
        hasMore: page.hasMore,
      });
      setMoreState("idle");
      if (!page.hasMore && document.activeElement === moreButton.current) input.current?.focus({ preventScroll: true });
    } catch {
      if (!controller.signal.aborted) setMoreState("failed");
    }
  }

  function handleOptionKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      show();
      if (products.length) {
        const last = products.length - 1;
        setActiveIndex((index) => event.key === "ArrowDown"
          ? Math.min(index + 1, last)
          : index < 0 ? last : Math.max(0, index - 1));
      }
    } else if (event.key === "Enter" && activeProduct) {
      event.preventDefault();
      close();
      router.push("/products/" + encodeURIComponent(activeProduct.slug));
    }
  }

  return (
    <div
      ref={root}
      className={"relative min-w-0 " + className}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          input.current?.focus({ preventScroll: true });
          close();
        }
      }}
    >
      <form action="/products" role="search" className="sen-search-form flex gap-2" onSubmit={close}>
        <label className="sr-only" htmlFor={listId + "-input"}>{bengali ? "পণ্য খুঁজুন" : "Search products"}</label>
        <input
          ref={input}
          id={listId + "-input"}
          name="q"
          type="text"
          value={query}
          onChange={(event) => {
            const value = event.target.value;
            if (value.trim() !== term) {
              paging.current?.abort();
              setMoreState("idle");
              setActiveIndex(-1);
              setResults(null);
            }
            setQuery(value);
            setOpen(true);
          }}
          onFocus={show}
          onClick={show}
          onKeyDown={handleOptionKeys}
          autoComplete="off"
          enterKeyHint="search"
          role="combobox"
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          aria-activedescendant={activeId}
          placeholder={bengali ? "পণ্য, SKU বা মডেল খুঁজুন" : "Search products, SKU or model"}
          className={"sen-search-input min-w-0 flex-1 rounded-xl border border-slate-300 bg-white text-slate-950 outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-100 " +
            (compact ? "h-9 px-3 text-base md:text-xs" : "h-12 px-4")}
        />
        <button type="submit" className={"sen-search-button shrink-0 rounded-xl bg-cyan-600 font-bold text-white transition hover:bg-cyan-500 " +
          (compact ? "h-9 px-3 text-xs" : "h-12 px-5")}>
          {bengali ? "খুঁজুন" : "Search"}
        </button>
      </form>
      {open ? (
        <div
          style={{ maxHeight: "min(28rem, var(--search-results-height, 45dvh))" }}
          className="absolute inset-x-0 top-full z-50 mt-2 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-950 shadow-2xl"
        >
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {!current ? <p role="status" className="px-4 py-3 text-sm text-slate-600">{bengali ? "পণ্য লোড হচ্ছে…" : "Loading products…"}</p> : null}
            {current?.failed ? <p role="status" className="px-4 py-3 text-sm text-slate-600">{bengali ? "পণ্যের পরামর্শ পাওয়া যাচ্ছে না। ক্যাটালগে খুঁজুন।" : "Product suggestions are unavailable. Try searching the catalogue."}</p> : null}
            {current && !current.failed && products.length === 0 ? (
              <p role="status" className="px-4 py-3 text-sm text-slate-600">{bengali ? "কোনো পণ্য পাওয়া যায়নি।" : term ? "No matching products." : "No products are available."}</p>
            ) : null}
            <ul id={listId} role="listbox" aria-label={term ? "Matching products" : "Browse products"} aria-busy={!current}>
              {products.map((product, index) => (
                <li key={product.id} role="presentation" className="border-b border-slate-100 last:border-0">
                  <Link
                    id={listId + "-" + product.id}
                    href={"/products/" + encodeURIComponent(product.slug)}
                    prefetch={false}
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === activeIndex}
                    className="block px-4 py-2.5 !text-slate-950 break-words hover:bg-cyan-50 focus:bg-cyan-50 aria-selected:bg-cyan-100"
                    onClick={close}
                  >
                    <strong className="block text-sm">{product.name}</strong>
                    <span className="mt-1 block text-xs !text-slate-600">{[product.sku, product.category].filter(Boolean).join(" · ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {current?.hasMore ? (
              <button ref={moreButton} type="button" disabled={moreState === "loading"} onClick={loadMore}
                className="w-full border-t border-slate-100 px-4 py-2.5 text-sm font-semibold text-cyan-800 hover:bg-cyan-50">
                {bengali ? moreState === "loading" ? "আরও পণ্য লোড হচ্ছে…" : moreState === "failed" ? "আবার চেষ্টা করুন" : "আরও পণ্য দেখুন" :
                  moreState === "loading" ? "Loading more products…" : moreState === "failed" ? "Retry loading products" : "Load more products"}
              </button>
            ) : null}
          </div>
          <Link href={catalogueHref} prefetch={false} onClick={close}
            className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold !text-cyan-800 hover:bg-cyan-50">
            {bengali ? term ? "খোঁজার ফলাফল দেখুন" : "ক্যাটালগ দেখুন" : term ? "View search results" : "Browse the catalogue"}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
