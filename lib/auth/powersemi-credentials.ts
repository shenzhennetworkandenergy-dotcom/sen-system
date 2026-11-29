export const powerSemiUsernamePattern = "[a-zA-Z][a-zA-Z0-9_\\-]{2,31}";
export const powerSemiPasswordHint = "অন্তত ১২টি অক্ষর দিন। বড় ও ছোট ইংরেজি অক্ষর এবং অন্তত একটি সংখ্যা রাখুন।";
export const powerSemiAuthDomain = "@accounts.powersemi.invalid";

export function normalizePowerSemiUsername(value: unknown) {
  if (typeof value !== "string") return null;
  const username = value.trim().toLowerCase();
  return /^[a-z][a-z0-9_-]{2,31}$/.test(username) ? username : null;
}

export function powerSemiFullName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name && name.length <= 200 ? name : null;
}

export function validPowerSemiPassword(password: string) {
  return password.length >= 12 && Buffer.byteLength(password, "utf8") <= 72 &&
    /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password);
}

export function customerContactEmail(profileEmail?: string | null, authEmail?: string | null) {
  const email = profileEmail || authEmail || "";
  return email.toLowerCase().endsWith(powerSemiAuthDomain) ? "" : email;
}
