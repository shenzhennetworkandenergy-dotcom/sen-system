const origin = new URL(process.env.HR_PAYROLL_JOB_ORIGIN || "http://127.0.0.1:3000");
const secret = process.env.HR_PAYROLL_JOB_SECRET ?? "";

if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1"
  || origin.pathname !== "/" || origin.username || origin.password || origin.search || origin.hash
  || secret.length < 32) {
  throw new Error("Configure a loopback ERP origin and the private payroll job secret.");
}

const response = await fetch(new URL("/api/hr/monthly-payroll", origin), {
  method: "POST",
  headers: { Authorization: "Bearer " + secret },
  redirect: "error",
  signal: AbortSignal.timeout(120_000),
});
if (!response.ok) throw new Error("Monthly payroll job failed with HTTP " + response.status + ".");

const result = await response.json();
if (!["not_due", "completed", "already_completed"].includes(result.status)) {
  throw new Error("Monthly payroll job returned an unexpected status.");
}
if (result.expenses) {
  const { warehouse_month, vouchers, support_month, supports } = result.expenses;
  console.log("Warehouse", warehouse_month, vouchers, "Charity", support_month, supports);
}
console.log(result.status, result.period_start ?? "", result.reviewed_employees ?? "");
