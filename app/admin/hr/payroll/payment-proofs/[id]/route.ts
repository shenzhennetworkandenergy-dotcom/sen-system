import { requireHrAdmin } from "@/lib/hr/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireHrAdmin();
  const { id } = await params;
  const db = createSupabaseAdminClient();
  const { data: proof } = await db.from("hr_payroll_payment_proofs")
    .select("storage_path,file_name,content_type").eq("id", id).maybeSingle();
  if (!proof) return new Response("Payment proof not found.", { status: 404 });
  const { data: file, error } = await db.storage.from("hr-documents").download(proof.storage_path);
  if (error || !file) return new Response("Could not open payment proof.", { status: 502 });
  return new Response(file, { headers: {
    "Content-Type": proof.content_type,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(proof.file_name)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
