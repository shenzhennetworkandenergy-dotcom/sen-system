export const customerPinPattern = "[0-9০-৯]{4,6}";
export const customerPinHelp = "Enter 4–6 digits.";
export const customerPinHelpBn = "৪ থেকে ৬টি সংখ্যা লিখুন।";

export function normalizeCustomerPin(value: unknown) {
  if (typeof value !== "string" || !/^[0-9০-৯]{4,6}$/.test(value)) return null;
  return value.replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
}

export function matchesPhoneEnding(pin: string, phone: unknown) {
  if (typeof phone !== "string") return false;
  const digits = phone.replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit))).replace(/\D/g, "");
  return digits.length >= pin.length && digits.endsWith(pin);
}
