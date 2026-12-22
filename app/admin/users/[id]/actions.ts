"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/session";
import { customerLoginEmail, generateCustomerPassword } from "@/lib/auth/customer-login-credentials";
import { rememberCustomerPin } from "@/lib/auth/customer-pin-delivery";
import { clearCustomerPinAttempts, customerPinEnabled, customerPinIdentity, customerPinPassword, generateCustomerPin } from "@/lib/auth/customer-pin";
import { customerPinHelp, matchesPhoneEnding, normalizeCustomerPin } from "@/lib/auth/customer-pin-format";
import { getPermissionCatalogue, getPermissionTemplates, updateAccountAccess, updatePermissionOverrides } from "@/lib/auth/permissions";
import { isAccountRole, isAccountStatus, uniqueStrings } from "@/lib/auth/access-validation";
import { normalizePowerSemiUsername, powerSemiAuthDomain, powerSemiFullName, validPowerSemiPassword } from "@/lib/auth/powersemi-credentials";
import { writeAuditLog } from "@/lib/audit/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { registerArchiveEntry, removeArchiveEntry } from "@/lib/deletion/archive";
import { getDeletionMode } from "@/lib/deletion/settings";

function destination(userId: string, type: "success" | "error", message: string) {
  return `/admin/users/${userId}?${type}=${encodeURIComponent(message)}`;
}

async function validatedSelection(formData: FormData, templateId: string) {
  const [catalogue, templates] = await Promise.all([getPermissionCatalogue(), getPermissionTemplates()]);
  const validKeys = new Set(catalogue.flatMap((module) => module.permissions.map((permission) => permission.key)));
  const selected = uniqueStrings(formData.getAll("permissionKeys"));
  if (selected.some((key) => !validKeys.has(key))) throw new Error("Invalid permission selection.");
  const template = templates.find((item) => item.id === templateId);
  if (!template) throw new Error("An active employee template is required.");
  const templateKeys = new Set(template.permissionKeys);
  return { selected, allowKeys: selected.filter((key) => !templateKeys.has(key)), denyKeys: template.permissionKeys.filter((key) => !selected.includes(key)) };
}

export async function updateUserAction(userId: string, formData: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const role = String(formData.get("role") ?? "");
  const status = String(formData.get("status") ?? "");
  const requestedTemplateId = String(formData.get("templateId") ?? "") || null;
  if (!isAccountRole(role) || !isAccountStatus(status)) redirect(destination(userId, "error", "Invalid role or status."));
  try {
    // A permission template only applies to employees. Passing a stale template
    // when changing an employee into a customer used to block that role change.
    const templateId = role === "employee" ? requestedTemplateId : null;
    const selection = role === "employee" && templateId ? await validatedSelection(formData, templateId) : null;
    await updateAccountAccess(profile.id, userId, role, status, templateId);
    if (selection && templateId) await updatePermissionOverrides(profile.id, userId, templateId, selection.allowKeys, selection.denyKeys);
  } catch (error) {
    console.error("Admin account access action failed", { message: error instanceof Error ? error.message : "Unknown error" });
    const message = error instanceof Error && /final active admin|own role|active employee template/i.test(error.message) ? error.message : "Unable to update account access.";
    redirect(destination(userId, "error", message));
  }
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
  redirect(destination(userId, "success", "Account access updated."));
}

export async function savePermissionsAction(userId: string, formData: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const templateId = String(formData.get("templateId") ?? "");
  try {
    const selection = await validatedSelection(formData, templateId);
    await updatePermissionOverrides(profile.id, userId, templateId, selection.allowKeys, selection.denyKeys);
  } catch (error) {
    console.error("Admin permission action failed", { message: error instanceof Error ? error.message : "Unknown error" });
    redirect(destination(userId, "error", "Unable to save employee permissions."));
  }
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/employee");
  redirect(destination(userId, "success", "Employee permissions saved."));
}

export type CustomerCredentialsState = {
  credentials?: { username: string; password: string };
  error?: string;
};

export async function generateCustomerCredentialsAction(
  userId: string,
): Promise<CustomerCredentialsState> {
  const { profile } = await requireProfile(["admin"]);
  if (profile.archived_at || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)) {
    return { error: "Unable to validate the customer account." };
  }

  const db = createSupabaseAdminClient();
  const [{ data: target, error: lookupError }, account] = await Promise.all([
    db.from("profiles").select("email,phone,role,status,archived_at").eq("id", userId).maybeSingle(),
    db.auth.admin.getUserById(userId),
  ]);
  if (lookupError || account.error || target?.role !== "customer" || target.status !== "active" || target.archived_at) {
    return { error: "An active customer account is required." };
  }
  const username = customerLoginEmail(target.email, account.data.user);
  if (!username) return { error: "The customer needs a verified login email matching the profile." };

  const pinIdentity = customerPinEnabled() ? customerPinIdentity({ email: username }) : null;
  const password = pinIdentity ? generateCustomerPin(target.phone) : generateCustomerPassword();
  const { error } = await db.auth.admin.updateUserById(userId, {
    password: pinIdentity ? customerPinPassword(pinIdentity, password) : password,
  });
  if (error) return { error: "Unable to set the customer’s password. Please try again." };
  if (pinIdentity) {
    await clearCustomerPinAttempts(pinIdentity);
    await rememberCustomerPin(userId, username.toLowerCase(), password).catch(() => {
      console.warn("Generated PIN reminder enrollment deferred.");
    });
  }

  await writeAuditLog({
    actorId: profile.id,
    actorRole: profile.role,
    targetProfileId: userId,
    action: "account.password_reset_by_admin",
    module: "users",
    entityType: "profile",
    entityId: userId,
    description: "Administrator generated a new password for the customer’s email login.",
  });
  return { credentials: { username, password } };
}

export async function resetUserPasswordAction(userId: string, formData: FormData) {
  const { profile } = await requireProfile(["admin"]);
  const temporaryPassword = String(formData.get("temporaryPassword") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect(destination(userId, "error", "Invalid account."));
  const supabase = createSupabaseAdminClient();
  const { data: target, error: lookupError } = await supabase.from("profiles").select("role,phone,archived_at").eq("id", userId).maybeSingle();
  if (lookupError || !target) redirect(destination(userId, "error", "Unable to validate this account."));
  let password = temporaryPassword;
  let pinIdentity: string | null = null;
  if (target.role === "customer" && customerPinEnabled()) {
    const pin = normalizeCustomerPin(temporaryPassword);
    if (!pin) redirect(destination(userId, "error", customerPinHelp));
    if (matchesPhoneEnding(pin, target.phone)) redirect(destination(userId, "error", "Choose a PIN different from the end of the customer’s phone number."));
    const account = await supabase.auth.admin.getUserById(userId);
    if (account.error || !account.data.user || target.archived_at) redirect(destination(userId, "error", "Unable to validate this customer account."));
    pinIdentity = customerPinIdentity(account.data.user);
    if (!pinIdentity) redirect(destination(userId, "error", "This customer needs a login email or phone number."));
    password = customerPinPassword(pinIdentity, pin);
  } else if (temporaryPassword.length < 12 || temporaryPassword.length > 72 || !/[a-z]/.test(temporaryPassword) || !/[A-Z]/.test(temporaryPassword) || !/[0-9]/.test(temporaryPassword)) {
    redirect(destination(userId, "error", "Temporary password must be 12-72 characters and include uppercase, lowercase and a number."));
  }
  const { error } = await supabase.auth.admin.updateUserById(userId, { password });
  if (error) {
    console.error("Admin password reset failed", { message: error.message, status: error.status });
    redirect(destination(userId, "error", "Unable to set the temporary password."));
  }
  if (pinIdentity) {
    await clearCustomerPinAttempts(pinIdentity);
    const pin = normalizeCustomerPin(temporaryPassword);
    if (pin && pinIdentity.startsWith("email:") && !pinIdentity.endsWith(powerSemiAuthDomain)) {
      await rememberCustomerPin(userId, pinIdentity.slice(6), pin).catch(() => {
        console.warn("Reset PIN reminder enrollment deferred.");
      });
    }
  }
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, targetProfileId: userId, action: "account.password_reset_by_admin", module: "users", entityType: "profile", entityId: userId, description: "Administrator set a temporary password. The password value was not recorded." });
  revalidatePath(`/admin/users/${userId}`);
  redirect(destination(userId, "success", pinIdentity ? "Customer PIN set. Share it privately." : "Temporary password set securely. Share it privately and ask the user to change it."));
}

export async function updatePowerSemiCustomerAction(userId: string, operation: "edit" | "transfer", formData: FormData) {
  const { profile } = await requireProfile(["admin"]);
  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect("/admin/users?error=Invalid%20account.");
  const fail = (message: string) => redirect(destination(userId, "error", message));
  const name = powerSemiFullName(formData.get("full_name"));
  if (!name) return fail("Enter the customer’s full name.");

  const db = createSupabaseAdminClient();
  const [{ data: target, error: profileError }, { data: login, error: loginError }] = await Promise.all([
    db.from("profiles").select("full_name,phone,role,archived_at").eq("id", userId).maybeSingle(),
    db.from("powersemi_customer_logins").select("username,auth_email").eq("profile_id", userId).maybeSingle(),
  ]);
  if (profileError || loginError || !target || target.role !== "customer" || target.archived_at || !login) {
    return fail("An unarchived PowerSemi customer account is required.");
  }

  const transfer = operation === "transfer";
  const username = transfer ? normalizePowerSemiUsername(formData.get("username")) : login.username;
  let password = String(formData.get("temporaryPassword") ?? "");
  let pinIdentity: string | null = null;
  if (!username || (transfer && username === login.username)) return fail("Enter a different, valid username for the new owner.");
  if (transfer) {
    if (customerPinEnabled()) {
      const pin = normalizeCustomerPin(password);
      if (!pin) return fail(customerPinHelp);
      if (matchesPhoneEnding(pin, target.phone)) return fail("Choose a PIN different from the end of the customer’s phone number.");
      pinIdentity = customerPinIdentity({ email: login.auth_email });
      if (!pinIdentity) return fail("Unable to verify the login identity.");
      password = customerPinPassword(pinIdentity, pin);
    } else if (!validPowerSemiPassword(password)) {
      return fail("Use 12–72 characters with uppercase and lowercase English letters and a number.");
    }
    const { data: taken, error } = await db.from("powersemi_customer_logins")
      .select("profile_id").eq("username", username).maybeSingle();
    if (error) return fail("Unable to check the new username.");
    if (taken) return fail("That username is already in use.");
  }

  const { error } = await db.auth.admin.updateUserById(userId, {
    app_metadata: { powersemi_owner_name: name, ...(transfer ? { powersemi_username: username } : {}) },
    ...(transfer ? { password } : {}),
  });
  if (error) {
    console.error("PowerSemi account change failed", { code: error.code, status: error.status });
    return fail("Unable to update the PowerSemi account.");
  }
  if (pinIdentity) await clearCustomerPinAttempts(pinIdentity);

  await writeAuditLog({
    actorId: profile.id,
    actorRole: profile.role,
    targetProfileId: userId,
    action: transfer ? "account.powersemi_transferred" : "account.powersemi_name_updated",
    module: "users",
    entityType: "profile",
    entityId: userId,
    description: transfer ? "Administrator transferred the PowerSemi customer account." : "Administrator updated the PowerSemi customer name.",
    oldValues: { username: login.username, full_name: target.full_name },
    newValues: { username, full_name: name },
  });
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  redirect(destination(userId, "success", transfer ? "PowerSemi account transferred. Share the new credentials privately." : "Customer name updated."));
}

export async function deleteUserAction(userId: string) {
  const { profile } = await requireProfile(["admin"]);
  if (!/^[0-9a-f-]{36}$/i.test(userId)) redirect(destination(userId, "error", "Invalid account."));
  if (profile.id === userId) redirect(destination(userId, "error", "You cannot delete your own administrator account."));
  const supabase = createSupabaseAdminClient();
  const { data: target, error: lookupError } = await supabase.from("profiles").select("id,email,full_name,role,status").eq("id", userId).maybeSingle();
  if (lookupError || !target) redirect(destination(userId, "error", "Unable to validate this account."));
  if (target.role === "admin" && target.status === "active") {
    const { count, error: countError } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin").eq("status", "active");
    if (countError || (count ?? 0) <= 1) redirect(destination(userId, "error", "The final active administrator cannot be deleted."));
  }
  const snapshot = { email: target.email, full_name: target.full_name, role: target.role, status: target.status };
  const mode = await getDeletionMode();
  if (mode.operation === "archive") {
    const archivedAt = new Date().toISOString();
    const reason = "Deleted while Permanent Deletion Mode was disabled";
    const { error: archiveError } = await supabase
      .from("profiles")
      .update({
        status: "disabled",
        archived_at: archivedAt,
        archived_by: profile.id,
        archive_reason: reason,
        updated_at: archivedAt,
      })
      .eq("id", userId);
    if (archiveError)
      redirect(destination(userId, "error", "Unable to archive this account."));
    try {
      await registerArchiveEntry(profile.id, {
        entityType: "user",
        entityId: userId,
        displayName: target.full_name ?? target.email ?? "User account",
        reason,
        metadata: {
          email: target.email,
          role: target.role,
          previous_status: target.status,
        },
      });
    } catch {
      redirect(
        destination(
          userId,
          "error",
          "The account was disabled, but the Archive index could not be updated.",
        ),
      );
    }
    await writeAuditLog({
      actorId: profile.id,
      actorRole: profile.role,
      targetProfileId: userId,
      action: "account.archived_by_admin",
      module: "users",
      entityType: "profile",
      entityId: userId,
      description:
        "Account moved to the Archive while permanent deletion was disabled.",
      oldValues: snapshot,
    });
    revalidatePath("/admin/users");
    revalidatePath("/admin/archive");
    revalidatePath("/admin");
    redirect(
      "/admin/users?success=Account%20moved%20to%20the%20Archive%20and%20sign-in%20disabled.",
    );
  }
  const dependencyChecks = await Promise.all([
    supabase.from("sales_orders").select("id",{count:"exact",head:true}).or(`customer_profile_id.eq.${userId},created_by.eq.${userId},updated_by.eq.${userId}`),
    supabase.from("products").select("id",{count:"exact",head:true}).or(`created_by.eq.${userId},updated_by.eq.${userId}`),
    supabase.from("inventory_movements").select("id",{count:"exact",head:true}).eq("initiated_by",userId),
    supabase.from("purchase_orders").select("id",{count:"exact",head:true}).or(`created_by.eq.${userId},updated_by.eq.${userId}`),
    supabase.from("journal_entries").select("id",{count:"exact",head:true}).or(`created_by.eq.${userId},posted_by.eq.${userId}`),
  ]);
  if (dependencyChecks.some(result=>result.error||(result.count??0)>0)) {
    redirect(
      destination(
        userId,
        "error",
        "This user owns order, product, inventory, purchasing, or finance history. Remove that test history first or turn off Permanent Deletion Mode to archive the account.",
      ),
    );
  }
  const { error } = await supabase.auth.admin.deleteUser(userId, false);
  if (error) {
    console.error("Admin account deletion failed", { message: error.message, status: error.status });
    redirect(destination(userId, "error", "This account cannot be permanently deleted because it has protected operational history. Disable it instead to preserve audit and business records."));
  }
  try {
    await removeArchiveEntry("user", userId);
  } catch {
    console.error("Deleted user archive entry cleanup failed", { userId });
  }
  await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "account.deleted_by_admin", module: "users", entityType: "profile", entityId: userId, description: "Unused user account permanently deleted by an administrator.", oldValues: snapshot });
  revalidatePath("/admin/users");
  revalidatePath("/admin/archive");
  revalidatePath("/admin");
  redirect("/admin/users?success=User%20account%20deleted.");
}
