import Image from "next/image";
import { usdOfficeEnabled } from "@/lib/waqia-usd/office-access";
import { customersPath, quotationPath } from "@/lib/waqia-usd/office-model";
import { routes } from "@/lib/constants/routes";
import { adminNavigation, visibleEmployeeNavigation } from "@/lib/navigation/dashboard";
import { DashboardNavigation } from "@/components/dashboard/DashboardNavigation";
import { ProductSearch } from "@/components/catalog/ProductSearch";
import { getDashboardWorkCounts } from "@/lib/dashboard/work-counts";
import { getCurrentProfile } from "@/lib/auth/session";
import { customerPath, showShenzhen } from "@/lib/customers/shenzhen-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { getEmployeeInventoryWorkCounts } from "@/lib/inventory/employee-inventory-work-counts";
import { getEmployeePendingWorkCount } from "@/lib/work-scheduler/data";
import { CompanyWhatsapp, type WhatsappDraft } from "@/components/whatsapp/CompanyWhatsapp";
import { hasCompanyWhatsappAccess } from "@/lib/whatsapp/server";

type DashboardShellProps = {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  headingActions?: React.ReactNode;
  headingClassName?: string;
  admin?: boolean;
  employeePermissions?: Iterable<string>;
  whatsappDraft?: WhatsappDraft;
};

export async function DashboardShell({ title, subtitle, children, headingActions, headingClassName = "", admin = false, employeePermissions, whatsappDraft }: DashboardShellProps) {
  const session = await getCurrentProfile();
  const { profile } = session;
  const isCustomer = profile?.role === "customer";
  const isEmployee = profile?.role === "employee";
  const showAdminNavigation = admin && profile?.role === "admin";
  const permissionSet = new Set(employeePermissions ?? []);
  const navigation = showAdminNavigation ? [...adminNavigation] : isEmployee ? visibleEmployeeNavigation(permissionSet) : [];
  if (showAdminNavigation && await showShenzhen(session)) {
    navigation.splice(navigation.findIndex(item => item.key === "users") + 1, 0, {
      key:"shenzhen-customers", label:"Shenzhen Customers", route:customerPath, iconKey:"users",
      group:"Administration", requiredPermission:null, implemented:true, adminVisible:true, employeeVisible:false,
    });
    if (usdOfficeEnabled()) {
      const common = { group:"Waqia USD" as const, requiredPermission:null, implemented:true, adminVisible:true, employeeVisible:false };
      navigation.splice(navigation.findIndex(item => item.group === "Commerce and Customers"), 0,
        { ...common, key:"usd-customers", label:"USD Customers", route:customersPath, iconKey:"users" },
        { ...common, key:"usd-quotation", label:"Create USD Quotation", route:quotationPath, iconKey:"quotations" },
      );
    }
  }
  let workCounts: Record<string, number> = {};
  try {
    if (showAdminNavigation) {
      const adminCounts = await getDashboardWorkCounts();
      workCounts = { ...adminCounts, hr: (adminCounts.attendance ?? 0) + (adminCounts.payroll ?? 0) };
    } else if (profile?.role === "employee" && profile.status === "active") {
      workCounts = await getEmployeeInventoryWorkCounts(profile.id, permissionSet);
      try {
        workCounts = { ...workCounts, "employee-work": await getEmployeePendingWorkCount(profile.id) };
      } catch (error) {
        console.error("Work Scheduler pending count unavailable", error);
      }
    }
  } catch (error) {
    console.error("Dashboard work counts unavailable", error);
  }
  let avatarUrl: string | null = null;
  if (profile?.avatar_path) {
    const signed = await createSupabaseAdminClient().storage
      .from("profile-avatars")
      .createSignedUrl(profile.avatar_path, 3600);
    avatarUrl = signed.data?.signedUrl ?? null;
  }

  return <div className="sen-dashboard-shell min-h-screen">
    <header className="sen-dashboard-header sticky top-0 z-30 border-b bg-[#07152f] text-white shadow-lg backdrop-blur">
      <div className="mx-auto flex min-h-14 max-w-[100rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 sm:px-5 md:flex-nowrap">
        <a href={routes.home} className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
          <span className="grid h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-white shadow-sm">
            <Image src="/brand/sen-official-logo.png" alt="SEN logo" width={144} height={144} className="h-full w-full object-contain" priority />
          </span>
        </a>
        <ProductSearch compact className="order-last w-full md:order-none md:max-w-md" />
        <nav aria-label="Account navigation" className="flex shrink-0 items-center gap-1 text-xs font-semibold sm:gap-2 sm:text-sm">
          {isCustomer ? <>
            <a href={routes.account} className="rounded-lg px-2.5 py-2 !text-slate-100 hover:bg-white/10 hover:!text-white">Dashboard</a>
            <a href={routes.cart} className="rounded-lg px-2.5 py-2 !text-slate-100 hover:bg-white/10 hover:!text-white">Cart</a>
          </> : null}
          <a href={routes.home} className={`rounded-lg px-2.5 py-2 !text-slate-100 hover:bg-white/10 hover:!text-white sm:px-3 ${isCustomer ? "hidden sm:inline-flex" : ""}`}>Public website</a>
          <a href={routes.profile} className="flex items-center gap-2 rounded-lg px-2 py-1.5 !text-slate-100 hover:bg-white/10 hover:!text-white">
            <ProfileAvatar imageUrl={avatarUrl} emoji={profile?.avatar_emoji} name={profile?.full_name} size={28} className="ring-1 ring-white/30" />
            <span className="hidden sm:inline">My Profile</span>
          </a>
          <a href={routes.logout} className="rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5 !text-white hover:bg-white/15 hover:!text-white sm:px-3">Logout</a>
        </nav>
      </div>
    </header>
    <div className={`mx-auto grid max-w-[100rem] gap-3 px-3 py-3 sm:px-5 sm:py-4 ${navigation.length ? "lg:grid-cols-[15rem_minmax(0,1fr)]" : ""}`}>
      {navigation.length ? <DashboardNavigation items={navigation} workCounts={workCounts} workCountsEndpoint={isEmployee ? "/api/employee/inventory/work-counts" : undefined}/> : null}
      <main className="sen-dashboard-content min-w-0">
        <div className={["sen-dashboard-title mb-3 flex flex-col gap-0.5 rounded-xl border px-4 py-3 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:gap-4", headingClassName].join(" ")}>
          <div className="min-w-0"><h1 className="text-2xl font-bold tracking-tight sm:text-[1.7rem]">{title}</h1><p className="mt-0.5 max-w-4xl text-sm text-[var(--muted-text)]">{subtitle}</p></div>
          {headingActions}
        </div>
        {children}
      </main>
    </div>
    {await hasCompanyWhatsappAccess(profile) ? <CompanyWhatsapp employee={profile?.role === "employee"} draft={whatsappDraft} /> : null}
  </div>;
}
