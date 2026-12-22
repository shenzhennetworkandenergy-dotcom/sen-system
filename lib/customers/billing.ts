export const billingLimits = {
  company_name: 200, full_name: 200, email: 320, phone: 60, alternate_phone: 60,
  address_line: 300, city: 120, region: 120, postal_code: 30, country: 100,
};
export type BillingField = keyof typeof billingLimits;
export type BillingIdentity = Record<BillingField, string | null>;
export type BillingRecord = { main: BillingIdentity; personal: BillingIdentity | null; revision: number };
export type BillingSnapshot = BillingIdentity & {
  personal?: boolean;
  address?: Record<string, unknown>;
  legacy?: boolean;
};
export type BillingChoice = { company: string; personal: string };
export function billingChoice(record?: BillingRecord | null): BillingChoice | undefined {
  return record?.main.company_name && record.personal?.full_name
    ? { company: record.main.company_name, personal: record.personal.full_name } : undefined;
}

export function billingTitle(identity: Partial<BillingIdentity>) {
  return identity.company_name?.trim() || identity.full_name?.trim() || identity.email?.trim() || "Customer";
}

export function billingContact(identity: Partial<BillingIdentity>) {
  const company = identity.company_name?.trim();
  const person = identity.full_name?.trim();
  return company && person && company.toLowerCase() !== person.toLowerCase() ? person : null;
}

export function billingFields(personal: boolean) {
  return (Object.keys(billingLimits) as BillingField[]).filter(key => !personal || key !== "company_name");
}

export function billingInputName(key: BillingField, personal: boolean) {
  return personal ? "personal_" + key : key === "email" ? "billing_email" : key;
}

export function readBillingIdentity(form: FormData, personal: boolean): BillingIdentity {
  const result = { company_name: null } as BillingIdentity;
  for (const key of billingFields(personal)) {
    const values = form.getAll(billingInputName(key, personal));
    if (values.length !== 1 || typeof values[0] !== "string") throw new Error("Reload this profile and complete the billing form.");
    const value = values[0].trim();
    if (value.length > billingLimits[key] || /[\x00-\x1f\x7f]/.test(value)) throw new Error("Invalid " + key.replaceAll("_", " ") + ".");
    result[key] = value || null;
  }
  if (!result.company_name && !result.full_name) throw new Error(personal ? "Enter the personal billing name." : "Enter a full name or company name.");
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw new Error("Enter a valid billing email.");
  return result;
}

export function billingAddress(identity: BillingSnapshot, fallback: Record<string, unknown>) {
  if (identity.address) return identity.address;
  if (!identity.address_line) return fallback;
  return {
    address_line_1: identity.address_line, city: identity.city, region: identity.region,
    postal_code: identity.postal_code, country_code: identity.country,
  };
}
