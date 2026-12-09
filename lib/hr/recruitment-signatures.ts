import "server-only";

import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MAX_RECRUITMENT_FILE_BYTES, RECRUITMENT_DOCUMENT_BUCKET } from "./recruitment-job-application";

export const applicantSignatureType = "applicant_signed";
export const hrSignatureType = "hr_signed";
export const recruitmentApplicationPath = "/employee/hr/recruitment/application";
export const recruitmentAdminPath = "/admin/hr/recruitment";

export async function withSignedRecruitmentPdf<T>(
  file: FormDataEntryValue | null,
  application: { id: string; profile_id: string },
  type: typeof applicantSignatureType | typeof hrSignatureType,
  save: (metadata: { requested_document_id: string; requested_file_name: string; requested_file_bytes: number }) => Promise<T>,
) {
  if (!(file instanceof File) || !file.size || file.type !== "application/pdf") {
    throw new Error("Upload the complete signed application as a PDF.");
  }
  if (file.size > MAX_RECRUITMENT_FILE_BYTES) throw new Error("The signed PDF must be 10 MB or smaller.");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!/^%PDF-[12]\.[0-9]/.test(bytes.subarray(0, 8).toString("ascii"))
    || !/%%EOF\s*$/.test(bytes.subarray(-1024).toString("ascii"))) {
    throw new Error("The signed file could not be read as a PDF. Scan or export it again.");
  }
  const db = createSupabaseAdminClient();
  const bucket = db.storage.from(RECRUITMENT_DOCUMENT_BUCKET);
  const id = randomUUID();
  const objectPath = `${application.profile_id}/${application.id}/${type}/${id}.pdf`;
  const upload = await bucket.upload(objectPath, bytes, { contentType: "application/pdf", upsert: false });
  if (upload.error) throw new Error("Unable to upload the signed PDF. Please try again.");
  try {
    return await save({
      requested_document_id: id,
      requested_file_name: file.name.replace(/[^\p{L}\p{N} ._()-]/gu, "").slice(0, 255) || "signed-application.pdf",
      requested_file_bytes: file.size,
    });
  } finally {
    // A transport error can happen after a successful commit. Keep any file referenced by a committed row.
    const stored = await db.from("hr_recruitment_job_documents").select("id").eq("id", id).maybeSingle();
    if (!stored.error && !stored.data) await bucket.remove([objectPath]);
  }
}
