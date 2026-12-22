import { billingContact, billingTitle, type BillingIdentity, type BillingRecord } from "./billing.ts";

export type DirectoryUser = BillingIdentity & {
  id: string;
  billing: Pick<BillingRecord, "main" | "personal"> | null;
  role: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export function userSuggestion(user: DirectoryUser) {
  const identity = user.billing?.main ?? user;
  return {
    id: user.id,
    title: billingTitle(identity),
    contact: billingContact(identity),
    personal: user.billing?.personal?.full_name,
    email: user.email,
    phone: identity.phone ?? user.phone,
    role: user.role,
    status: user.status,
  };
}

export type UserSuggestion = ReturnType<typeof userSuggestion>;

function normalize(text: string) {
  return text.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")
    .replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x9e6));
}

// Only suggest spelling variants for names, never approximate a phone, email or ID.
function similarName(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
  return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function rankUsers(users: DirectoryUser[], query: string) {
  const text = normalize(query);
  const digits = /^[+()\s\d.-]+$/.test(text) ? text.replace(/\D/g, "") : "";
  const tokens = digits.length >= 3 ? [digits] : text.split(" ");
  const ranked = [];
  for (const user of users) {
    const names: string[] = [];
    const fields: string[] = [];
    if (text.length >= 8) fields.push(user.id);
    for (const entry of [user, user.billing?.main, user.billing?.personal]) {
      if (!entry) continue;
      for (const value of [entry.company_name, entry.full_name]) if (value) names.push(normalize(value));
      for (const value of [entry.email, entry.address_line, entry.city, entry.region, entry.postal_code, entry.country]) {
        if (value) fields.push(normalize(value));
      }
      for (const phone of [entry.phone, entry.alternate_phone]) {
        if (phone) fields.push(normalize(phone).replace(/\D/g, ""));
      }
    }
    const values = names.concat(fields);
    const scores = tokens.map(token => {
      if (values.includes(token)) return 0;
      if (values.some(value => value.startsWith(token))) return 1;
      if (values.some(value => value.includes(token))) return 2;
      if (/^\p{L}{4,}$/u.test(token) && names.some(name => name.split(" ").some(word => similarName(token, word)))) return 3;
      return Infinity;
    });
    const score = Math.max(...scores);
    if (Number.isFinite(score)) ranked.push({ user, score, title: billingTitle(user.billing?.main ?? user) });
  }
  return ranked.sort((a, b) => a.score - b.score || a.title.localeCompare(b.title, "en", { sensitivity: "base" })
    || a.user.id.localeCompare(b.user.id)).map(match => match.user);
}
