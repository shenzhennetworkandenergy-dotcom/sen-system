import { DashboardShell } from "@/components/dashboard/Shell";
import { EnglishDownload } from "@/components/mobile/EnglishDownload";
import release from "@/config/attendance-receiver-release.json";
import { getPermissionMatrix } from "@/lib/auth/permissions";
import { requireProfile } from "@/lib/auth/session";

export default async function DownloadsPage() {
  const { profile } = await requireProfile(["admin", "employee"]);
  const isAdmin = profile.role === "admin";
  const permissions = isAdmin ? undefined : (await getPermissionMatrix(profile.id)).effectiveKeys;

  return (
    <DashboardShell
      title="Downloads"
      subtitle="Get SEN software for Android and Windows."
      admin={isAdmin}
      employeePermissions={permissions}
    >
      <div className="max-w-4xl space-y-5">
        <EnglishDownload />
        <section aria-labelledby="receiver-download" className="rounded-2xl border bg-[var(--surface)] p-5 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <h2 id="receiver-download" className="text-xl font-semibold">SEN Attendance Receiver</h2>
              <p className="text-sm text-[var(--muted-text)]">
                Connect a Granding FacePro2 to SEN ERP from a PC or server on the same office network.
              </p>
              <p className="text-sm font-medium">Version {release.version} · Windows 64-bit · MSI installer</p>
              <p className="text-sm text-[var(--muted-text)]">Windows 10/11 or Windows Server 2019 and later with Desktop Experience.</p>
            </div>
            <a href="/downloads/attendance-receiver" className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)]">
              Download Windows installer
            </a>
          </div>
          <details className="mt-5 border-t pt-4 text-sm">
            <summary className="cursor-pointer font-medium">Installer verification</summary>
            <p className="mt-2 text-[var(--muted-text)]">This release is unsigned. SHA-256 checksum</p>
            <code className="mt-1 block break-all text-xs">{release.sha256}</code>
          </details>
        </section>
        <section aria-labelledby="receiver-setup" className="rounded-2xl border bg-[var(--surface)] p-5 sm:p-7">
          <h2 id="receiver-setup" className="text-lg font-semibold">Set up an office</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6">
            <li>
              Register a separate device for the terminal in {isAdmin ? (
                <a href="/admin/hr/settings" className="font-semibold underline underline-offset-2">SEN HR Settings</a>
              ) : "SEN HR Settings through your HR administrator"}. Use the device key issued by www.sen.com.bd and map each terminal User ID to its SEN employee.
            </li>
            <li>Run the MSI and approve the Windows administrator prompt. Open <strong>SEN Attendance Receiver</strong> from the Start menu.</li>
            <li>Choose the PC&apos;s LAN IP, enter the FacePro2 IP and device key, and select the time zone shown on the terminal. The default receiver port is <strong>8081</strong>. Select <strong>Save and start</strong>.</li>
            <li>In FacePro2 <strong>COMM → Cloud Server Settings</strong>, select ADMS and enter the receiver&apos;s PC IP and port. Use a reserved LAN IP for the PC so this address stays stable.</li>
            <li>Give a Check-In with a mapped employee and verify it in SEN Attendance. The receiver runs as a Windows service, including when nobody is signed in.</li>
          </ol>
        </section>
      </div>
    </DashboardShell>
  );
}
