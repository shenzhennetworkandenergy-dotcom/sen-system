import { timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const secret = process.env.HR_PAYROLL_JOB_SECRET ?? "";
  const expected = Buffer.from("Bearer " + secret);
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  if (secret.length < 32 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const actor = process.env.HR_PAYROLL_JOB_ADMIN_ID ?? "";
  const firstDate = process.env.HR_PAYROLL_JOB_FIRST_DATE ?? "";
  if (!uuid.test(actor) || !/^\d{4}-(0[1-9]|1[0-2])-05$/.test(firstDate)) {
    return Response.json({ error: "Monthly payroll job is not configured." }, { status: 503 });
  }

  // Independent transactions. A retry can safely finish either task.
  const db = createSupabaseAdminClient();
  const [{ data, error }, expenses] = await Promise.all([
    db.rpc("generate_hr_monthly_payroll_v1", {
      actor_profile_id: actor,
      first_payroll_date: firstDate,
    }),
    db.rpc("prepare_monthly_expenses_v1", { actor_profile_id: actor }),
  ]);
  if (expenses.error) {
    console.error("Monthly expense preparation failed", { code: expenses.error.code });
    return Response.json({ error: "Monthly expense preparation failed." }, { status: 503 });
  }
  if (error) {
    console.error("Scheduled payroll generation failed", { code: error.code });
    return Response.json({ error: "Monthly payroll generation failed." }, { status: 503 });
  }
  return Response.json({ ...data, expenses: expenses.data }, { headers: { "Cache-Control": "no-store" } });
}
