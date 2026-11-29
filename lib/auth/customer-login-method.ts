import "server-only";
import { cookies } from "next/headers";

export type CustomerLoginMethod = "email" | "phone" | "username";
const cookieName = "sen-customer-login-method";

export async function lastCustomerLoginMethod(): Promise<CustomerLoginMethod | null> {
  const value = (await cookies()).get(cookieName)?.value;
  return value === "email" || value === "phone" || value === "username" ? value : null;
}

export async function rememberCustomerLoginMethod(method: CustomerLoginMethod) {
  // The browser's auth session and password manager handle credentials separately.
  (await cookies()).set(cookieName, method, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 90 * 24 * 60 * 60,
  });
}
