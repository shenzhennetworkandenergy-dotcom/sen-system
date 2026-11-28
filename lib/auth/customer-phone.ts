import { normalizeCustomerPhone } from "@/lib/customers/basic";

export function normalizeAccountPhone(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 60) return null;
  const compact = value.trim()
    .replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
    .replace(/[\s().-]/g, "");
  const bangladesh = /^(?:(?:\+|00)?880)?0?(1[3-9]\d{8})$/.exec(compact);
  if (bangladesh) return "+880" + bangladesh[1];
  if (/^(?:\+|00)880/.test(compact)) return null;
  try {
    return normalizeCustomerPhone(compact);
  } catch {
    return null;
  }
}

export function accountPhoneInputValue(normalized: string) {
  return normalized.startsWith("+880") ? "0" + normalized.slice(4) : normalized;
}
