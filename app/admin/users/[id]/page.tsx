import { notFound } from "next/navigation";
import { connection } from "next/server";

import { billingTitle, billingContact } from "@/lib/customers/billing";
import { customerBilling } from "@/lib/customers/billing-server";
import { DashboardShell } from "@/components/dashboard/Shell";
import { CustomerClassificationEditor } from "@/components/customers/CustomerClassificationEditor";
import { customerLoginEmail } from "@/lib/auth/customer-login-credentials";
import { customerPinEnabled } from "@/lib/auth/customer-pin";
import { customerPinHelp, customerPinPattern } from "@/lib/auth/customer-pin-format";
import { EmployeeBusinessAccessEditor } from "@/components/customers/EmployeeBusinessAccessEditor";
import { PermissionChecklist } from "@/components/permissions/PermissionChecklist";
import { ConfirmSubmitButton } from "@/components/ui/ConfirmSubmitButton";
import { getPermissionCatalogue, getPermissionMatrix, getPermissionTemplates } from "@/lib/auth/permissions";
import { normalizePowerSemiUsername, powerSemiUsernamePattern } from "@/lib/auth/powersemi-credentials";
import { accountPortals, isAccountPortal, portalLabels } from "@/lib/auth/portals";
import { requireProfile } from "@/lib/auth/session";
import { getCustomerClassification, getCustomerClassificationOptions } from "@/lib/customers/classification-server";
import { getEmployeeBusinessAccess, getEmployeeBusinessAccessOptions } from "@/lib/customers/employee-business-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { deletionActionCopy } from "@/lib/deletion/policy";
import { getDeletionMode } from "@/lib/deletion/settings";
import { deleteUserAction, generateCustomerCredentialsAction, resetUserPasswordAction, savePermissionsAction, updatePowerSemiCustomerAction, updateUserAction } from "./actions";
import { CustomerLoginCredentials } from "./CustomerLoginCredentials";

export const dynamic = "force-dynamic";

export default async function AdminUserDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ success?: string; error?: string; classificationSuccess?: string; classificationError?: string; businessAccessSuccess?: string; businessAccessError?: string }> }) {
  await connection();
  await requireProfile(["admin"]);
  const [{ id }, message] = await Promise.all([params, searchParams]);
  const supabase = createSupabaseAdminClient();
  const deletionMode = await getDeletionMode();
  const { data: user, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (error) {
    console.error("Admin user detail query failed", { code: error.code, message: error.message, details: error.details, hint: error.hint });
    return <DashboardShell admin title="User detail" subtitle="Review profile details, employment access, permissions and activity."><div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900"><h2 className="text-lg font-semibold">Unable to load user details</h2><p className="mt-2 text-sm">Your admin session is still active, but this profile could not be loaded.</p></div></DashboardShell>;
  }
  if (!user) notFound();
  const billing = await customerBilling(id);
  const userRole = user.role;
  const portals = isAccountPortal(userRole) ? accountPortals(userRole) : [];
  const hasEmployeePortal = portals.includes("employee") && !user.archived_at;

  const [modules, templates, matrix, authResult] = await Promise.all([getPermissionCatalogue(), getPermissionTemplates(), getPermissionMatrix(id, hasEmployeePortal ? "employee" : "session"), supabase.auth.admin.getUserById(id)]);
  if (authResult.error) console.error("Admin auth account detail query failed", { message: authResult.error.message, status: authResult.error.status });
  const authUser = authResult.data.user;
  const powerSemiUsername = normalizePowerSemiUsername(authUser?.app_metadata.powersemi_username);
  const defaultTemplate = templates.find((template) => template.is_default) ?? templates[0] ?? null;
  const selectedTemplate = matrix.template?.is_active ? matrix.template : defaultTemplate;
  const isEmployee = userRole === "employee";
  const isCustomer = userRole === "customer";
  const usesCustomerPin = isCustomer && customerPinEnabled();
  const resetInput = usesCustomerPin
    ? { inputMode: "numeric" as const, pattern: customerPinPattern, minLength: 4, maxLength: 6 }
    : { minLength: 12, maxLength: 72 };
  const selectedKeys = isEmployee ? matrix.effectiveKeys : [];
  const accountAction = updateUserAction.bind(null, id);
  const permissionAction = savePermissionsAction.bind(null, id);
  const profileValues = [
    ["Full name", user.full_name], ["Email", user.email], ["Phone", user.phone], ["Country", user.country ?? user.country_name ?? user.country_code],
    ["Customer type", user.customer_type], ["Company", user.company_name], ["Primary role", isAccountPortal(userRole) ? portalLabels[userRole] : userRole], ["Portal access", portals.map((portal) => portalLabels[portal]).join(", ")], ["Status", user.status],
    ["Address line", user.address_line], ["City", user.city], ["Region", user.region], ["Postal code", user.postal_code],
    ["Created", user.created_at ? new Date(user.created_at).toLocaleString() : null], ["Last updated", user.updated_at ? new Date(user.updated_at).toLocaleString() : null],
  ];
  const authValues = [
    ["Authentication ID", authUser?.id], ["PowerSemi username", powerSemiUsername],
    ["Authentication email", powerSemiUsername ? null : authUser?.email], ["Authentication phone", authUser?.phone],
    ["Email confirmed", authUser?.email_confirmed_at ? new Date(authUser.email_confirmed_at).toLocaleString() : "Not confirmed"],
    ["Phone confirmed", authUser?.phone_confirmed_at ? new Date(authUser.phone_confirmed_at).toLocaleString() : "Not confirmed"],
    ["Last sign-in", authUser?.last_sign_in_at ? new Date(authUser.last_sign_in_at).toLocaleString() : "Never"],
    ["Auth created", authUser?.created_at ? new Date(authUser.created_at).toLocaleString() : null],
    ["Auth updated", authUser?.updated_at ? new Date(authUser.updated_at).toLocaleString() : null],
    ["Providers", Array.isArray(authUser?.app_metadata?.providers) ? authUser.app_metadata.providers.join(", ") : authUser?.app_metadata?.provider],
  ];
  const safeMetadata = (value: Record<string, unknown> | undefined) => Object.fromEntries(Object.entries(value ?? {}).filter(([key]) => !/password|token|secret|key|session/i.test(key)));
  const classification = isCustomer ? await getCustomerClassification(id) : null;
  const classificationOptions = isCustomer ? await getCustomerClassificationOptions() : null;
  const { data: customerAddresses, error: customerAddressesError } = isCustomer
    ? await supabase.from("customer_addresses").select("id,recipient_name,phone,address_line_1,address_line_2,area,city,region,postal_code,country_code,is_default_shipping").eq("profile_id", id).order("updated_at", { ascending: false })
    : { data: null, error: null };
  if (customerAddressesError) console.error("Admin customer address query failed", { code: customerAddressesError.code, message: customerAddressesError.message });
  const employeeBusinessAccess = isEmployee ? await getEmployeeBusinessAccess(id) : [];
  const employeeBusinessAccessOptions = isEmployee ? await getEmployeeBusinessAccessOptions() : [];

  return <DashboardShell admin title={billingTitle(billing.main)} subtitle="Complete profile, account access, employee permissions and activity.">
    {message.success ? <p className="mb-5 rounded border border-green-200 bg-green-50 p-3 text-green-900">{message.success}</p> : null}
    {message.error ? <p className="mb-5 rounded border border-red-200 bg-red-50 p-3 text-red-900">{message.error}</p> : null}
    <section className="mb-5 rounded-2xl border bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Billing identities</h2>
        {!user.archived_at && <a className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white" href={`/admin/users/${id}/edit`}>Edit billing details</a>}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {[billing.main,billing.personal].map((entry,index) => entry && <div key={index} className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-slate-700 [overflow-wrap:anywhere]">
          <p className="mb-1 text-xs font-bold uppercase tracking-wide text-indigo-800">{index ? "Personal" : entry.company_name ? "Company · Default" : "Individual"}</p>
          <p className="text-base font-bold text-slate-950">{billingTitle(entry)}</p>
          {billingContact(entry) && <p>Contact Person · {billingContact(entry)}</p>}
          <p>{[entry.phone,entry.alternate_phone,entry.email].filter(Boolean).join(" · ")}</p>
          <p>{[entry.address_line,entry.city,entry.region,entry.postal_code,entry.country].filter(Boolean).join(", ")}</p>
        </div>)}
      </div>
    </section>
    {authUser ? <section className="mb-6 rounded-2xl border bg-[var(--surface)] p-6"><h2 className="text-xl font-semibold">Authentication account</h2><p className="mt-2 text-sm text-[var(--muted-text)]">All safe authentication details available to administrators are shown below. Passwords are never readable because Supabase stores secure password hashes.</p><dl className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{authValues.map(([label, item]) => <div key={label}><dt className="text-sm text-[var(--muted-text)]">{label}</dt><dd className="mt-1 break-words font-medium">{item ?? "—"}</dd></div>)}</dl><details className="mt-5 rounded border p-4"><summary className="cursor-pointer font-semibold">Safe account metadata</summary><pre className="mt-3 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify({ app_metadata: safeMetadata(authUser.app_metadata), user_metadata: safeMetadata(authUser.user_metadata) }, null, 2)}</pre></details></section> : <section className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950"><h2 className="font-semibold">Authentication record unavailable</h2><p className="mt-2 text-sm">The profile exists, but its Supabase Auth record could not be loaded.</p></section>}
    <section className="rounded-2xl border bg-[var(--surface)] p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-[var(--muted-text)]">Complete profile</p><h2 className="text-xl font-semibold">Account information</h2></div><div className="flex max-w-full flex-wrap items-center gap-3">{!user.archived_at ? <a href={`/admin/users/${id}/edit`} className="rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-[var(--primary-foreground)]">{isCustomer ? "Edit Customer" : "Edit profile"}</a> : null}<code className="max-w-full truncate rounded bg-[var(--muted-surface)] px-3 py-2 text-xs" title={user.id}>{user.id}</code></div></div><dl className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{profileValues.map(([label, item]) => <div key={label}><dt className="text-sm text-[var(--muted-text)]">{label}</dt><dd className="mt-1 font-medium capitalize">{item ?? "—"}</dd></div>)}</dl></section>
    {isCustomer ? <section className="mt-6 rounded-2xl border bg-[var(--surface)] p-6"><h2 className="text-xl font-semibold">Saved billing and delivery addresses</h2>{customerAddressesError ? <p className="mt-3 text-sm text-red-800">Unable to load saved addresses.</p> : customerAddresses?.length ? <div className="mt-4 grid gap-3 md:grid-cols-2">{customerAddresses.map((address) => <article key={address.id} className="rounded-xl border p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{address.recipient_name}</h3>{address.is_default_shipping ? <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-800">Default delivery</span> : null}</div><p className="mt-2 text-sm leading-6">{address.address_line_1}{address.address_line_2 ? `, ${address.address_line_2}` : ""}<br/>{address.area ? `${address.area}, ` : ""}{address.city}{address.region ? `, ${address.region}` : ""}{address.postal_code ? ` ${address.postal_code}` : ""} · {address.country_code}<br/>{address.phone}</p></article>)}</div> : <p className="mt-3 text-sm text-[var(--muted-text)]">No saved address is available.</p>}</section> : null}
    {isCustomer && user.status === "active" && !user.archived_at && !powerSemiUsername ? (
      <CustomerLoginCredentials
        username={customerLoginEmail(user.email, authUser)}
        usesPin={usesCustomerPin}
        generate={generateCustomerCredentialsAction.bind(null, id)}
      />
    ) : null}
    {classification && classificationOptions ? <CustomerClassificationEditor customerId={id} categories={classificationOptions.categories} districts={classificationOptions.districts} selectedCategorySlugs={classification.categories.map((category) => category.slug)} selectedDistrictCode={classification.districtCode} error={message.classificationError} success={message.classificationSuccess} /> : null}
    {isEmployee ? <EmployeeBusinessAccessEditor employeeId={id} categories={employeeBusinessAccessOptions} selectedCategorySlugs={employeeBusinessAccess.map((category) => category.slug)} error={message.businessAccessError} success={message.businessAccessSuccess} /> : null}
    <form action={accountAction} className="mt-6 rounded-2xl border bg-[var(--surface)] p-6"><h2 className="text-xl font-semibold">Role and account status</h2><p className="mt-2 text-sm text-[var(--muted-text)]">An administrator can change any account role. Employee permissions are managed separately and are never shown for customers.</p><div className={`mt-4 grid gap-4 ${isEmployee ? "md:grid-cols-3" : "md:grid-cols-2"}`}><label>Role<select name="role" defaultValue={user.role} className="mt-1 w-full rounded border p-3"><option value="customer">Customer</option><option value="employee">Employee</option><option value="admin">Administrator</option></select></label><label>Status<select name="status" defaultValue={user.status} className="mt-1 w-full rounded border p-3"><option value="active">Active</option><option value="suspended">Suspended</option><option value="disabled">Disabled</option></select></label>{isEmployee ? <label>Employee baseline<select name="templateId" defaultValue={selectedTemplate?.id} className="mt-1 w-full rounded border p-3" disabled={!templates.length}>{templates.map((template) => <option key={template.id} value={template.id}>{template.name}{template.is_default ? " (Default)" : ""}</option>)}</select></label> : <input type="hidden" name="templateId" value=""/>}</div><p className="mt-3 text-sm text-[var(--muted-text)]">The final active administrator cannot be downgraded or suspended.</p>{isEmployee && selectedTemplate ? <div className="mt-6"><h3 className="mb-4 text-lg font-semibold">Employee baseline preview</h3><PermissionChecklist modules={modules} initialSelected={selectedKeys} templateKeys={selectedTemplate.permissionKeys} allowKeys={matrix.allowKeys} denyKeys={matrix.denyKeys}/></div> : user.role === "admin" ? <p className="mt-6 rounded border bg-[var(--muted-surface)] p-4 font-semibold">The Administrator portal grants full administrative access.</p> : <p className="mt-6 rounded border bg-[var(--muted-surface)] p-4 text-sm">Customer accounts have no staff-permission controls. Choose Employee and save to assign the default staff template.</p>}<button className="mt-5 rounded bg-[var(--primary)] px-4 py-3 font-semibold text-[var(--primary-foreground)]">Save account access</button></form>
    {hasEmployeePortal ? <section className="mt-6 rounded-2xl border bg-[var(--surface)] p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Employee portal permissions</h2><p className="mt-1 text-sm text-[var(--muted-text)]">These settings apply when this account uses the Employee portal.</p></div><a href={`/admin/permissions?employee=${id}`} className="rounded border px-4 py-2 text-sm font-semibold">Open focused permission editor</a></div>{selectedTemplate ? <form action={permissionAction} className="mt-5"><label className="mb-5 block">Baseline template<select name="templateId" defaultValue={selectedTemplate.id} className="mt-1 w-full rounded border p-3 md:max-w-md">{templates.map((template) => <option key={template.id} value={template.id}>{template.name}{template.is_default ? " (Default)" : ""}</option>)}</select></label><p className="mb-4 text-sm"><b>Configured access</b> {matrix.effectiveKeys.length} · Template: {matrix.templateKeys.length} · Additional grants: {matrix.allowKeys.length} · Removed: {matrix.denyKeys.length}</p><PermissionChecklist modules={modules} initialSelected={matrix.effectiveKeys} templateKeys={selectedTemplate.permissionKeys} allowKeys={matrix.allowKeys} denyKeys={matrix.denyKeys}/><button className="mt-5 rounded bg-[var(--primary)] px-4 py-3 font-semibold text-[var(--primary-foreground)]">Save this employee’s permissions</button></form> : <p className="mt-3 text-red-800">No active employee template is available.</p>}</section> : null}
    {isCustomer && powerSemiUsername && !user.archived_at ? (
      <section className="mt-6 rounded-2xl border bg-[var(--surface)] p-6">
        <h2 className="text-xl font-semibold">PowerSemi account</h2>
        <p className="mt-2 text-sm">Username <strong>{powerSemiUsername}</strong></p>
        <form action={updatePowerSemiCustomerAction.bind(null, id, "edit")} className="mt-4 flex max-w-xl flex-wrap items-end gap-3">
          <label className="flex-1">Full name<input name="full_name" defaultValue={user.full_name ?? ""} maxLength={200} required className="mt-1 w-full rounded border p-3" /></label>
          <button className="rounded border px-4 py-3 font-semibold">Save name</button>
        </form>
        <form action={updatePowerSemiCustomerAction.bind(null, id, "transfer")} className="mt-6 grid max-w-xl gap-3 border-t pt-5">
          <h3 className="font-semibold">Transfer account</h3>
          <p className="text-sm text-[var(--muted-text)]">The account keeps its existing order history. The old sign-in is revoked and the new owner receives the new username and {usesCustomerPin ? "PIN" : "temporary password"}.</p>
          <label>New owner’s full name<input name="full_name" maxLength={200} required className="mt-1 w-full rounded border p-3" /></label>
          <label>New username<input name="username" autoComplete="off" pattern={powerSemiUsernamePattern} maxLength={32} required className="mt-1 w-full rounded border p-3" /></label>
          <label>
            {usesCustomerPin ? "New owner’s PIN" : "New temporary password"}
            <input name="temporaryPassword" type="password" autoComplete="new-password" {...resetInput} required className="mt-1 w-full rounded border p-3" />
            {usesCustomerPin ? <span className="mt-1 block text-sm text-[var(--muted-text)]">{customerPinHelp}</span> : null}
          </label>
          <ConfirmSubmitButton confirmation="Transfer this PowerSemi account and its order history to the new owner?" className="justify-self-start rounded border px-4 py-3 font-semibold">Transfer account</ConfirmSubmitButton>
        </form>
      </section>
    ) : null}
    <section className="mt-6 rounded-2xl border bg-[var(--surface)] p-6"><h2 className="text-xl font-semibold">Activity and sales history</h2><p className="mt-2 text-[var(--muted-text)]">Review this account’s safe activity timeline and customer purchase history.</p><div className="mt-4 flex flex-wrap gap-3"><a href={`/admin/activity/${id}`} className="inline-block rounded border px-4 py-2 font-semibold">Open activity timeline</a>{user.role==="customer"?<a href={`/admin/users/${id}/sales`} className="inline-block rounded border px-4 py-2 font-semibold">Open sales history</a>:null}</div></section>
    <section className="mt-6 rounded-2xl border bg-[var(--surface)] p-6">
      <h2 className="text-xl font-semibold">Credential security</h2>
      <p className="mt-2 text-sm text-[var(--muted-text)]">
        {usesCustomerPin ? "Set a new PIN when the customer requests recovery. Share it through a private channel."
          : "The current password cannot be displayed. Set a temporary password only when the account owner requests recovery, then share it through a private channel."}
      </p>
      <form action={resetUserPasswordAction.bind(null, id)} className="mt-4 flex max-w-xl flex-col gap-3 sm:flex-row">
        <label className="flex-1">
          {usesCustomerPin ? "Customer PIN" : "Temporary password"}
          <input type="password" name="temporaryPassword" {...resetInput} required autoComplete="new-password" className="mt-1 w-full rounded border p-3" />
          {usesCustomerPin ? <span className="mt-1 block text-sm text-[var(--muted-text)]">{customerPinHelp}</span> : null}
        </label>
        <button className="self-end rounded bg-[var(--primary)] px-4 py-3 font-semibold text-[var(--primary-foreground)]">
          {usesCustomerPin ? "Set customer PIN" : "Set temporary password"}
        </button>
      </form>
    </section>
    <section className="mt-6 rounded-2xl border border-red-300 bg-red-50 p-6 text-red-950"><h2 className="text-xl font-semibold">Remove user account</h2><p className="mt-2 text-sm">{deletionMode.permanentEnabled ? "Permanent Deletion Mode is enabled. An unused account will be removed permanently; accounts owning protected business records cannot be purged." : "Archive protection is enabled. The account will be disabled, hidden from the main user list, and moved to the recoverable Archive."}</p><form action={deleteUserAction.bind(null, id)}><ConfirmSubmitButton confirmation={`${deletionActionCopy(deletionMode.permanentEnabled).confirmation} User: ${user.full_name ?? user.email ?? "this user"}`} className="mt-4 rounded border border-red-700 bg-white px-4 py-3 font-semibold text-red-800">{deletionActionCopy(deletionMode.permanentEnabled).button}</ConfirmSubmitButton></form></section>
  </DashboardShell>;
}
