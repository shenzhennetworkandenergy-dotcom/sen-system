import sanitizeHtml from "sanitize-html";
import { visibleProduct } from "./catalog.mjs";

// Retain technical symbols (Ω, µ, °, etc.) and remove translated aliases such as "Qiangshi (强世)".
const cleanAlias = text => text.replace(/\s*[(（][\p{Script=Han}\s]+[)）]/gu, "");
const unsuitable = text =>
  /[\p{Script=Bengali}\p{Script=Han}\p{Script=Arabic}\p{Script=Cyrillic}\p{Script=Devanagari}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}৳¥￥]|\b(?:BDT|RMB|CNY|taka|yuan)\b|https?:\/\/|storage_path/iu.test(text);

function field(value) {
  if (!["string", "number", "boolean"].includes(typeof value)) return "";
  const text = cleanAlias(String(value)).replace(/\s+/g, " ").trim();
  return unsuitable(text) || /[<>]/.test(text) ? "" : text;
}

// The description is the only HTML fragment in the response. Keep SEN's lists and
// tables but never carry links, embedded media, styles or event handlers to Waqia.
function overview(value) {
  if (typeof value !== "string") return "";
  const html = sanitizeHtml(value, {
    allowedTags: [
      "p", "br", "strong", "b", "em", "i", "u", "s", "h2", "h3", "h4", "ul", "ol", "li",
      "blockquote", "code", "pre", "table", "thead", "tbody", "tr", "th", "td",
    ],
    allowedAttributes: {},
    nonTextTags: ["script", "style", "textarea", "option", "iframe", "svg", "math", "template", "object"],
    transformTags: { h2: "h3" },
    textFilter: text => unsuitable(cleanAlias(text)) ? "" : cleanAlias(text),
    exclusiveFilter: frame =>
      ["tr", "p", "li", "h2", "h3", "h4"].includes(frame.tag) && unsuitable(cleanAlias(frame.text)),
  }).trim();
  return html.replace(/<[^>]*>/g, "").trim() ? html : "";
}

function specifications(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return [];
  const pairs = [];
  for (const [key, raw] of Object.entries(source)) {
    const label = field(key.replaceAll("_", " "));
    if (!label || /\b(?:price|cost|stock|inventory|private|internal|supplier|warehouse|currency|id|margin)\b/i.test(label)) continue;
    const value = Array.isArray(raw) ? raw.map(field).filter(Boolean).join(", ") : field(raw);
    if (value) pairs.push([label, value]);
  }
  return pairs;
}

export function productDetails(row) {
  if (!visibleProduct(row)) return null;
  const brand = Array.isArray(row.brands) ? row.brands[0] : row.brands;
  const information = [
    ["SKU", field(row.sku)],
    ["Model number", field(row.model_number)],
    ["Manufacturer part number", field(row.manufacturer_part_number)],
    ["Brand", field(brand?.name)],
    ["Country of origin", field(row.country_of_origin)],
    ["Serial tracking", typeof row.serial_tracking_required === "boolean"
      ? (row.serial_tracking_required ? "Required" : "Not required") : ""],
  ].filter(([, value]) => value);
  return {
    id: row.slug,
    overview: overview(row.description),
    specifications: specifications(row.specifications),
    information,
  };
}
