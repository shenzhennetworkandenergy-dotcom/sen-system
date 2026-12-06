import { randomUUID } from "node:crypto";
import { getCurrentProfile } from "@/lib/auth/session";
import { WhatsappFailure } from "@/lib/whatsapp/cloud";
import { whatsappDocumentRecipient } from "@/lib/whatsapp/document-delivery";
import { createPayrollPrintProof, createWhatsappDocumentToken, readDocumentReference, verifyWhatsappDocumentToken } from "@/lib/whatsapp/document-link";
import { renderWhatsappDocumentPdf } from "@/lib/whatsapp/document-pdf";
import { sendOnce } from "@/lib/whatsapp/outbox";
import { isWhatsappSameOrigin } from "@/lib/whatsapp/security";
import { createCloudClient, hasCompanyWhatsappAccess, hasOpenWhatsappReplyWindow, readWhatsappJson, whatsappConnectionConfiguration, whatsappInboxConfiguration, whatsappOutboxDirectory } from "@/lib/whatsapp/server";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!isWhatsappSameOrigin(request)) return json({ error: "Request not allowed." }, 403);
  const { profile } = await getCurrentProfile();
  if (!profile || !(await hasCompanyWhatsappAccess(profile))) return json({ error: "WhatsApp permission required." }, 403);
  const inbox = whatsappInboxConfiguration();
  const config = whatsappConnectionConfiguration();
  const outbox = whatsappOutboxDirectory();
  if (!inbox || !config || config.phoneId !== inbox.phoneId || !outbox) return json({ error: "WhatsApp sending is unavailable." }, 503);
  let input: Record<string, unknown>;
  try {
    const value = await readWhatsappJson(request);
    if (!value || typeof value !== "object") throw new Error();
    input = value as Record<string, unknown>;
  } catch { return json({ error: "Invalid document request." }, 400); }
  const document = readDocumentReference(input.document);
  if (!document || (input.mode !== "prepare" && input.mode !== "send")) return json({ error: "Invalid document request." }, 400);
  const isPayroll = document.kind === "payroll_voucher";
  const recipientLabel = isPayroll ? "employee" : "customer";
  if (isPayroll && profile.role !== "admin") return json({ error: "HR administrator access is required." }, 403);

  try {
    const target = await whatsappDocumentRecipient(profile, document, config.phoneId);
    if (!target) return json({ error: isPayroll
      ? "Check the employee’s Personal phone in HR and confirm that it is a valid WhatsApp number assigned to this employee."
      : "Check that you have access to the document and that its active customer has a valid, uniquely linked WhatsApp number." }, 422);
    const windowOpen = await hasOpenWhatsappReplyWindow(config.phoneId, target.recipient);
    if (input.mode === "prepare") {
      const token = createWhatsappDocumentToken(document, target.customerId, inbox.appSecret);
      return json({ recipient: target.recipient, name: target.name, reference: target.reference, draft: target.draft,
        token, windowOpen, requestId: randomUUID() });
    }

    const token = typeof input.token === "string" ? input.token : "";
    const prepared = verifyWhatsappDocumentToken(token, inbox.appSecret);
    if (prepared?.id !== document.id || prepared.kind !== document.kind || prepared.customerId !== target.customerId
      || input.recipient !== target.recipient) {
      return json({ error: `The document or ${recipientLabel} changed. Close and reopen to review it again.`, code: "changed" }, 409);
    }
    if (!windowOpen) return json({ error: `Ask the ${recipientLabel} to message SEN on WhatsApp to reopen the reply window.`, code: "window" }, 422);
    const requestId = input.requestId;
    if (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
      return json({ error: "Close and reopen to review the document again.", code: "changed" }, 400);
    }
    const cloud = createCloudClient(config);
    await sendOnce(outbox, profile.id, requestId, { kind: "document", to: target.recipient, document, customerId: target.customerId }, async () => {
      await cloud.verifySender();
      const proof = isPayroll ? createPayrollPrintProof(token, inbox.appSecret) : undefined;
      const { pdf, filename } = await renderWhatsappDocumentPdf(token, proof);
      const mediaId = await cloud.uploadPdf(pdf, filename);
      return cloud.send({ kind: "document", to: target.recipient, mediaId, filename });
    });
    return json({ accepted: true });
  } catch (error) {
    if (error instanceof WhatsappFailure) return json({ error: error.message, code: error.code }, error.code === "unknown" ? 409 : 422);
    return json({ error: "Could not confirm the WhatsApp request. Check the conversation before sending again.", code: "unknown" }, 503);
  }
}
