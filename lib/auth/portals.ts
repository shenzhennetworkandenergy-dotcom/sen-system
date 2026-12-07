import type { AccountRole } from "../constants/routes";

export const portalLabels: Record<AccountRole, string> = {
  admin: "Administrator",
  employee: "Employee",
  customer: "Customer",
};

export function accountPortals(role: AccountRole): readonly AccountRole[] {
  if (role === "admin") return ["admin", "employee", "customer"];
  if (role === "employee") return ["employee", "customer"];
  return ["customer"];
}

export function isAccountPortal(value: unknown): value is AccountRole {
  return value === "admin" || value === "employee" || value === "customer";
}

export function accountRolesForPortal(portal: AccountRole) {
  return (["admin", "employee", "customer"] as const).filter((role) => accountPortals(role).includes(portal));
}

export const privatePortalCookie = "sen-private-portal-auth";

export function isPrivatePortalCookie(name: string) {
  return name === privatePortalCookie || name.startsWith(privatePortalCookie + ".");
}
