"use client";
import Image from "next/image";
import { useState } from "react";
import {
  automationSections,
  optionalContacts,
  type StorePage,
} from "@/lib/public-website/automation";
import { websiteAssets } from "@/lib/public-website/presentation";
import type { WebsiteContent } from "@/lib/public-website/content";

type Store = WebsiteContent<"automation">;
const input =
  "mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2.5 text-sm font-normal text-slate-950";
const button =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 disabled:opacity-40";
const palettes = [
  ["SEN", "#ffffff", "#f2f5f9", "#101f32", "#ff641b"],
  ["Ocean", "#f0f8ff", "#e2f4fc", "#082d51", "#0377cb"],
  ["Forest", "#eff9f5", "#d6f4eb", "#0b3d34", "#008365"],
  ["Graphite", "#151e2b", "#263444", "#101521", "#ffb23e"],
];
function ink(hex: string) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 >
    0.179
    ? "#000000"
    : "#ffffff";
}
const imagePath = (image: string) =>
  "/api/public-website/image/" + image + "?draft=1";

export function AutomationPreview({ content: s }: { content: Store }) {
  const src = s.background
    ? imagePath(s.background)
    : "/website/automation.webp";
  return (
    <div
      className="overflow-hidden rounded-xl border border-slate-200"
      lang="bn"
    >
      <div
        className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm"
        style={{ backgroundColor: s.barColor, color: ink(s.barColor) }}
      >
        <span>{s.delivery}</span>
        <span>
          {s.aboutVisibility === "show" && s.aboutLabel}　
          {s.contactVisibility === "show" && s.contactLabel}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2 text-sm text-slate-800">
        <Image
          unoptimized
          alt={s.logoAlt}
          width={115}
          height={42}
          className="max-h-12 object-contain"
          src={s.logo ? imagePath(s.logo) : "/website/automation.svg"}
        />
        <span>
          {s.accountLabel}　{s.navQuote}　{s.cartLabel}
        </span>
      </div>
      <div
        className="relative isolate grid items-center gap-2 p-5 sm:grid-cols-2"
        style={{ background: s.heroColor, color: ink(s.heroColor) }}
      >
        <div className="min-w-0 break-words">
          <small className="font-semibold tracking-widest">{s.eyebrow}</small>
          <h2 className="my-2 text-2xl font-bold">
            {s.title}
            <br />
            {s.secondLine}{" "}
            <span style={{ color: s.accentColor }}>{s.titleAccent}</span>
          </h2>
          <p className="text-sm">{s.description}</p>
          <span
            className="mt-3 inline-block rounded-md px-3 py-1.5 text-sm font-semibold"
            style={{ background: s.accentColor, color: ink(s.accentColor) }}
          >
            {s.browseLabel}
          </span>
          <span className="ml-2 text-sm">{s.quoteLabel}</span>
        </div>
        {s.photoMode === "show" && (
          <Image
            unoptimized
            src={src}
            alt=""
            width={450}
            height={250}
            className="max-h-56 w-full object-contain"
          />
        )}
      </div>
      <div
        className="p-4"
        style={{
          backgroundColor: s.pageColor,
          color: ink(s.pageColor),
          backgroundImage:
            s.wallpaper && s.pageTexture === "show"
              ? "linear-gradient(" +
                s.pageColor +
                "e0," +
                s.pageColor +
                "e0),url(" +
                imagePath(s.wallpaper) +
                ")"
              : "none",
          backgroundSize: "cover",
        }}
      >
        {s.brandVisibility === "show" && <p>{s.brandsLabel}</p>}
        <strong>{s.productsLabel}</strong>
        {s.helpVisibility === "show" && (
          <p className="mt-2 text-sm">
            {s.helpTitle} {s.helpText} · {s.helpLabel}
          </p>
        )}
      </div>
      <div
        className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm"
        style={{ background: s.barColor, color: ink(s.barColor) }}
      >
        {s.footer}
        <span>
          {s.pages
            ?.filter((p) => p.visible)
            .map((p) => p.title)
            .join(" · ")}
        </span>
      </div>
    </div>
  );
}
export function AutomationEditor({ content }: { content: Store }) {
  const [s, set] = useState(content);
  const pages = s.pages ?? [];
  const change = (name: string, value: string) =>
    set((prev) => ({ ...prev, [name]: value }));
  const setPages = (next: StorePage[]) =>
    set((prev) => ({ ...prev, pages: next }));
  const update = (index: number, fields: Partial<StorePage>) =>
    setPages(pages.map((p, i) => (i === index ? { ...p, ...fields } : p)));
  const move = (from: number, to: number) => {
    const next = pages.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    setPages(next);
  };
  return (
    <>
      <section className="rounded-xl border bg-white p-4">
        <h2 className="text-lg font-bold">
          SEN Automation · Live design preview
        </h2>
        <p className="mb-3 mt-1 text-sm text-slate-600">
          Changes here stay private until you save and publish. Preview saved
          drafts to check uploaded images. Products, stock and prices are
          managed only in Industrial Automation.
        </p>
        <AutomationPreview content={s} />
      </section>
      {automationSections.map(({ title, fields }, index) => (
        <details
          key={title}
          open={index === 0}
          className="rounded-xl border bg-white p-4"
        >
          <summary className="cursor-pointer font-semibold text-slate-950">
            {title}
          </summary>
          {index === 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {palettes.map(
                ([name, pageColor, heroColor, barColor, accentColor]) => (
                  <button
                    key={name}
                    type="button"
                    className={button + " inline-flex items-center gap-1.5"}
                    onClick={() =>
                      set((prev) => ({
                        ...prev,
                        pageColor,
                        heroColor,
                        barColor,
                        accentColor,
                      }))
                    }
                  >
                    <span
                      className="h-4 w-4 rounded-full border"
                      style={{ background: barColor }}
                    />
                    <span
                      className="h-4 w-4 rounded-full border"
                      style={{ background: accentColor }}
                    />
                    {name}
                  </button>
                ),
              )}
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {fields.map(([name, label, , limit]) => {
              const value = s[name],
                optional = optionalContacts.has(name);
              const props = {
                name,
                value,
                maxLength: limit,
                required: !optional,
                className: input,
              };
              const visible =
                name.endsWith("Visibility") ||
                name === "photoMode" ||
                name === "pageTexture";
              return (
                <label
                  key={name}
                  className={
                    "text-sm font-semibold " +
                    (limit >= 200 ? "sm:col-span-2" : "")
                  }
                >
                  {label}
                  {optional && (
                    <small className="font-normal text-slate-600">
                      {" "}
                      · optional
                    </small>
                  )}
                  {name === "storeStatus" || visible ? (
                    <select
                      className={input}
                      name={name}
                      value={value}
                      onChange={(e) => change(name, e.target.value)}
                    >
                      {visible ? (
                        <>
                          <option value="show">Show</option>
                          <option value="hide">Hide</option>
                        </>
                      ) : (
                        <>
                          <option value="open">Open</option>
                          <option value="paused">Paused</option>
                        </>
                      )}
                    </select>
                  ) : name.endsWith("Color") ? (
                    <span className="mt-1 flex items-center gap-3 rounded-lg border p-1.5">
                      <input
                        name={name}
                        type="color"
                        className="h-9 w-16 cursor-pointer"
                        value={value}
                        onChange={(e) => change(name, e.target.value)}
                      />
                      <code>{value}</code>
                    </span>
                  ) : limit >= 200 &&
                    !["facebook", "email", "mapLink"].includes(name) ? (
                    <textarea
                      {...props}
                      rows={limit > 1000 ? 6 : 3}
                      onChange={(e) => change(name, e.target.value)}
                    />
                  ) : (
                    <input
                      {...props}
                      type={
                        name === "email"
                          ? "email"
                          : name === "phone" || name === "whatsapp"
                            ? "tel"
                            : name === "facebook" || name === "mapLink"
                              ? "url"
                              : "text"
                      }
                      onChange={(e) => change(name, e.target.value)}
                    />
                  )}
                </label>
              );
            })}
          </div>
          {index === 0 && (
            <div className="mt-5">
              <h3 className="font-bold">Logo & background images</h3>
              <p className="text-sm text-slate-600">
                JPG, PNG or WebP · up to 4 MB each. Choose Hide to use only
                colour.
              </p>
              {websiteAssets.automation.map(({ key, label, fallback }) => (
                <div
                  key={key}
                  className="mt-3 flex flex-wrap items-center gap-4 border-t pt-3"
                >
                  {s[key] || fallback ? (
                    <Image
                      src={s[key] ? imagePath(s[key]) : fallback}
                      alt=""
                      width={96}
                      height={64}
                      unoptimized
                      className="h-16 w-24 rounded-md border object-contain"
                    />
                  ) : (
                    <span
                      className="h-16 w-24 rounded-md border"
                      style={{ backgroundColor: s.pageColor }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <label className="text-sm font-semibold">
                      {label}
                      <input
                        type="file"
                        name={key}
                        className={input}
                        accept="image/jpeg,image/png,image/webp"
                      />
                    </label>
                    {s[key] && (
                      <label className="mt-2 block text-sm">
                        <input type="checkbox" name={"reset:" + key} /> Restore
                        default
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </details>
      ))}
      <details className="rounded-xl border bg-white p-4">
        <summary className="cursor-pointer font-semibold">
          Additional pages · {pages.length} / 12
        </summary>
        <p className="mt-3 text-sm text-slate-600">
          Add information pages to the footer, for example delivery or
          frequently asked questions. Use plain text. The first line of each
          paragraph is preserved.
        </p>
        <input type="hidden" name="pages" value={JSON.stringify(pages)} />
        {pages.map((p, index) => (
          <fieldset
            key={index}
            className="my-4 space-y-3 rounded-lg border bg-slate-50 p-4"
          >
            <label className="block text-sm font-semibold">
              Page title
              <input
                required
                maxLength={70}
                className={input}
                value={p.title}
                onChange={(e) => update(index, { title: e.target.value })}
              />
            </label>
            <label className="block text-sm font-semibold">
              Page address · /info/
              <input
                required
                pattern="[a-z0-9][a-z0-9\-]*"
                maxLength={60}
                className={input}
                value={p.slug}
                onChange={(e) => update(index, { slug: e.target.value })}
              />
            </label>
            <label className="block text-sm font-semibold">
              Page content
              <textarea
                required
                maxLength={6000}
                className={input}
                rows={5}
                value={p.body}
                onChange={(e) => update(index, { body: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label>
                <input
                  type="checkbox"
                  checked={p.visible}
                  onChange={(e) => update(index, { visible: e.target.checked })}
                />{" "}
                Show on site
              </label>
              <button
                type="button"
                disabled={!index}
                className={button}
                onClick={() => move(index, index - 1)}
              >
                Move up
              </button>
              <button
                type="button"
                disabled={index === pages.length - 1}
                className={button}
                onClick={() => move(index, index + 1)}
              >
                Move down
              </button>
              <button
                type="button"
                className={button}
                onClick={() => setPages(pages.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          </fieldset>
        ))}
        <button
          type="button"
          className={button + " mt-3"}
          disabled={pages.length >= 12}
          onClick={() =>
            setPages([
              ...pages,
              {
                title: "",
                body: "",
                slug: "page-" + Date.now(),
                visible: true,
              },
            ])
          }
        >
          + Add page
        </button>
      </details>
    </>
  );
}
