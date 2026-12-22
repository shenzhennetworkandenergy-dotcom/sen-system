"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type Results<T> = { matches: T[]; total: number };

export function DirectorySearch<T extends { id: string }>({ resource, initialValue, placeholder, children }: {
  resource: "users" | "products";
  initialValue: string;
  placeholder: string;
  children: (item: T) => ReactNode;
}) {
  const isProduct = resource === "products";
  const prefix = isProduct ? "product" : "user";
  const profilePath = "/admin/" + resource + "/";
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(initialValue);
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<{ query: string; results: Results<T> | null }>();
  const [active, setActive] = useState(-1);
  const results = response?.query === query ? response.results : undefined;
  const matches = results?.matches ?? [];

  function search(field: HTMLInputElement) {
    const params = new URLSearchParams();
    if (field.form && field.value.trim()) {
      new FormData(field.form).forEach((v, k) => { if (typeof v === "string") params.set(k, v); });
    }
    setActive(-1);
    setQuery(params.toString());
  }

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/admin/" + resource + "/search", {
          method: "POST", body: new URLSearchParams(query), signal: controller.signal,
        });
        const data = res.ok ? await res.json() : null;
        const results = data ? { matches: data[resource], total: data.total } : null;
        if (!controller.signal.aborted) setResponse({ query, results });
      } catch {
        if (!controller.signal.aborted) setResponse({ query, results: null });
      }
    }, 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, resource]);

  function close() {
    setQuery("");
    setActive(-1);
  }

  return <div className={isProduct ? "relative min-w-0" : "relative min-w-0 xl:col-span-2"} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <label className={isProduct ? "sr-only" : "block text-sm font-semibold"} htmlFor={prefix + "-search"}>Search {resource}</label>
    <div className={isProduct ? "relative" : "relative mt-1"}>
      <input id={prefix + "-search"} name="q" type="search" role="combobox"
        aria-autocomplete="list" aria-expanded={!!query} aria-controls={query ? prefix + "-matches" : undefined}
        aria-activedescendant={matches[active] ? "match-" + matches[active].id : undefined}
        autoComplete="off" spellCheck={false} maxLength={80} value={value}
        placeholder={placeholder}
        className={isProduct ? "w-full rounded-lg border p-2.5" : "w-full rounded-lg border p-3 font-normal"}
        onFocus={event => search(event.currentTarget)}
        onClick={event => { if (!query) search(event.currentTarget); }}
        onChange={event => { setValue(event.target.value); search(event.currentTarget); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && query) { event.preventDefault(); close(); }
          if (event.key === "Enter" && matches[active]) {
            event.preventDefault();
            router.push(profilePath + matches[active].id);
            close();
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!query) return search(event.currentTarget);
            if (!matches.length) return;
            const next = event.key === "ArrowDown" ? (active + 1) % matches.length : active <= 0 ? matches.length - 1 : active - 1;
            setActive(next);
            list.current?.children[next]?.scrollIntoView({ block: "nearest" });
          }
        }}/>
    </div>
    {query && <div className={"absolute left-0 top-full z-50 mt-1 w-full overflow-hidden rounded-[14px] bg-white text-slate-900 shadow-2xl ring-1 ring-blue-200" + (isProduct ? " sm:min-w-[min(30rem,75vw)]" : "")}
      onMouseDown={event => event.preventDefault()}>
      <div className="flex items-center justify-between gap-2 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-950">
        <span role="status">{results === undefined ? "Searching…" : results === null ? "Search unavailable. Try Apply filters."
          : results.total === 0 ? "No matches with these filters" : results.total === 1 ? "1 match"
          : results.total > matches.length ? "First " + matches.length + " of " + results.total + " matches" : results.total + " matches"}</span>
        {!!results?.total && <button type="submit" className="text-blue-700 hover:underline">View all →</button>}
      </div>
      <div id={prefix + "-matches"} ref={list} role="listbox" aria-label={"Matching " + resource}
        className="max-h-[min(36dvh,22rem)] divide-y divide-slate-100 overflow-y-auto overscroll-contain">
        {matches.map((item, index) => <a key={item.id} id={"match-" + item.id}
          href={profilePath + item.id} role="option" tabIndex={-1} aria-selected={active === index}
          className="flex items-center gap-3 px-3 py-3 hover:bg-sky-50 aria-selected:bg-blue-100">
          {children(item)}
        </a>)}
      </div>
    </div>}
  </div>;
}
