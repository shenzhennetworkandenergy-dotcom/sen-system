import { getDashboardWorkCounts } from "@/lib/dashboard/work-counts";
import { routes } from "@/lib/constants/routes";
import { getEffectivePermissions, isAdmin } from "@/lib/auth/permissions";
import { requireProfile } from "@/lib/auth/session";

const links = [
  ["Overview", routes.adminHr],
  ["Employees", routes.adminHrEmployees],
  ["Organization", routes.adminHrDepartments],
  ["Attendance", routes.adminHrAttendance],
  ["Corrections", routes.adminHrAttendanceCorrections],
  ["Leave", routes.adminHrLeaves],
  ["Recruitment", routes.adminHrRecruitment],
  ["Payroll", routes.adminHrPayroll],
  ["Performance", routes.adminHrPerformance],
  ["Reports", routes.adminHrReports],
  ["Settings & devices", routes.adminHrSettings],
] as const;

export async function HrAdminNavigation() {
  const { profile } = await requireProfile();
  const counts = isAdmin(profile) ? await getDashboardWorkCounts() : {};
  const mayViewRecruitment = isAdmin(profile) || (await getEffectivePermissions(profile.id)).has("hr.manage_recruitment");
  return (
    <nav aria-label="HR administration" className="mb-4 flex gap-2 overflow-x-auto rounded-xl border bg-[var(--surface)] p-2 text-sm">
      {links.filter(([label]) => label !== "Recruitment" || mayViewRecruitment).map(([label, href]) => (
        <a key={href} href={href} className="shrink-0 rounded-lg px-3 py-2 font-semibold transition hover:bg-blue-50 hover:text-blue-800">
          {label}
          {!!counts[label.toLowerCase()] && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{counts[label.toLowerCase()]}</span>}
        </a>
      ))}
    </nav>
  );
}
