import { hrCard, hrSecondary } from "./HrPage";

export function EmployeeCardLinks({ basePath }: { basePath: string }) {
  return (
    <section className={`${hrCard} my-5`}>
      <h2 className="font-semibold">Employee cards</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {[["id-card", "Employee ID Card"], ["visiting-card", "e-Visiting Card"]].map(([kind, label]) => (
          <div key={kind} className="rounded-xl border p-3">
            <h3 className="font-medium">{label}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <a className={hrSecondary} href={`${basePath}/${kind}`} target="_blank" rel="noreferrer">View {label}</a>
              <a className="font-semibold underline" href={`${basePath}/${kind}?download=1`}>Download PDF</a>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
