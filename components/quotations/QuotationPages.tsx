"use client";

import Image from "next/image";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { fitQuotationRows } from "@/lib/quotations/document";

const continuationHeight = 32;
const printRoundingAllowance = 6;

type Props = {
  reference: string;
  isDraft: boolean;
  issueDate: string;
  validityDate: string;
  introduction: ReactNode;
  columns: ReactNode;
  rows: ReactNode[];
  closing: ReactNode;
};

export function QuotationPages({
  reference, isDraft, issueDate, validityDate, introduction, columns, rows, closing,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<ReturnType<typeof fitQuotationRows> | null>(null);
  const pages = layout?.ends.at(-1) === rows.length ? layout.ends : [rows.length];
  const padding = layout?.padding ?? 0;

  useLayoutEffect(() => {
    const container = root.current!;
    const sheet = container.querySelector("main")!;
    const heading = sheet.querySelector("header")!;
    const intro = sheet.querySelector("[data-introduction]")!;
    const footer = sheet.querySelector("footer")!;
    const table = container.querySelector("table")!;
    const closingBlock = container.querySelector("[data-closing]")!;
    const lines = Array.from(container.querySelectorAll("tbody tr"));
    const height = (node: Element) => node.getBoundingClientRect().height;

    // Measure at the real A4 width. Rows can wrap differently with each SKU, font and price.
    function measure() {
      const tableFrame = height(table.parentElement!) - height(table.tBodies[0]);
      const room = parseFloat(getComputedStyle(sheet).minHeight)
        - height(heading) - height(footer) - tableFrame - printRoundingAllowance;
      // Remove our own added padding so successive measurements converge.
      const next = fitQuotationRows(lines.map(line => height(line) - 2 * padding), {
        first: room - height(intro),
        continuation: room - continuationHeight,
        closing: height(closingBlock),
      });
      setLayout(previous => previous?.padding === next.padding &&
        previous.ends.length === next.ends.length &&
        previous.ends.every((end, index) => end === next.ends[index]) ? previous : next);
    }

    measure();
    const observer = new ResizeObserver(measure);
    for (const node of [heading, intro, table, footer, closingBlock, ...lines]) observer.observe(node);
    return () => observer.disconnect();
  }, [rows, layout, padding, introduction, closing, columns]);

  return (
    <div
      ref={root}
      data-quotation-pagination={layout === null ? "pending" : "ready"}
      style={{ "--quotation-padding": (4 + padding) + "px" } as CSSProperties}
    >
      {pages.map((end, pageIndex) => {
        const start = pages[pageIndex - 1] ?? 0;
        return (
          <main
            key={pageIndex}
            className="quotation-page mx-auto mb-5 flex min-h-[297mm] w-[210mm] flex-col bg-white text-[13px] text-slate-900 shadow-2xl break-after-page last:mb-0 last:break-after-auto print:shadow-none"
          >
            <header className="border-b-4 border-[#1d4ed8] bg-[#0f2747] px-6 py-4 text-white">
              <div className="flex items-start justify-between gap-6">
                <div className="flex items-start gap-3">
                  <span className="rounded-lg bg-white p-1.5 shadow-sm">
                    <Image
                      src="/brand/sen-official-logo.png"
                      alt="SEN"
                      width={48}
                      height={48}
                      priority
                    />
                  </span>
                  <div>
                    <h1 className="text-lg font-black tracking-tight">
                      SHENZHEN ENERGY AND NETWORKS
                    </h1>
                    <p className="mt-1 max-w-[390px] text-[11px] leading-5 text-slate-200">
                      House- 67, Level-3, Laboratory Road, New Elephant Road
                      (Backside of Multiplan Center), Dhaka- 1205
                      <br />
                      Call/WhatsApp: +8801805226599 · sen.com.bd ·
                      szwaqia@vip.163.com
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <h2 className="text-xl font-black tracking-[0.05em]">
                    {isDraft ? "DRAFT QUOTATION" : "QUOTATION"}
                  </h2>
                  <p className="mt-1 font-mono text-xs">
                    {reference}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-200">
                    {isDraft ? "Created" : "Issue"}: {issueDate}
                  </p>
                  <p className="text-[11px] font-bold text-blue-200">
                    Valid until: {validityDate}
                  </p>
                  <p className="text-[11px] text-slate-300">
                    {pages.length > 1 ? "Page " + (pageIndex + 1) + " of " + pages.length : "\u00a0"}
                  </p>
                </div>
              </div>
            </header>
            {pageIndex === 0 ? (
              <div data-introduction className="flow-root">{introduction}</div>
            ) : (
              <p className="px-6 py-2 text-xs font-semibold text-slate-600" style={{ height: continuationHeight }}>
                Quotation {reference} · continued from page {pageIndex}
              </p>
            )}
            {end > start && (
              <section className="px-6">
                <div className="border border-slate-300">
                  <table className="w-full table-fixed text-left text-xs">
                    {columns}
                    <tbody>{rows.slice(start, end)}</tbody>
                  </table>
                </div>
              </section>
            )}
            {pageIndex === pages.length - 1 && <div data-closing>{closing}</div>}
            <footer className="mt-auto border-t border-slate-200 px-6 py-3 text-center text-[11px] text-slate-500">
              Thank you for choosing SEN · +8801805226599 · sen.com.bd ·
              szwaqia@vip.163.com
            </footer>
          </main>
        );
      })}
    </div>
  );
}
