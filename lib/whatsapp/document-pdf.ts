import "server-only";

import { renderLocalDocumentPdf } from "@/lib/pdf/document-page";
import { WhatsappFailure } from "./cloud";
import { payrollPrintProofHeader } from "./document-link";

export async function renderWhatsappDocumentPdf(token: string, payrollPrintProof?: string) {
  try {
    return await renderLocalDocumentPdf("/whatsapp/documents/" + encodeURIComponent(token), {
      headers: payrollPrintProof ? { [payrollPrintProofHeader]: payrollPrintProof } : undefined,
    });
  } catch {
    throw new WhatsappFailure("unavailable", "The ERP could not create the PDF. Reopen this document to try again.");
  }
}
