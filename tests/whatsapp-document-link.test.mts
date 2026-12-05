import assert from "node:assert/strict";
import test from "node:test";
import { createPayrollPrintProof, createWhatsappDocumentToken, readDocumentReference, verifyPayrollPrintProof, verifyWhatsappDocumentToken } from "../lib/whatsapp/document-link.ts";
import { moneyReceiptNumber } from "../lib/sales/payment-receipt.ts";

test("a document token authorizes one type, document and customer until it expires", () => {
  const now = Date.UTC(2026, 10, 26);
  const secret = "local-test-secret";
  const document = { kind: "quotation" as const, id: "be4e39ec-f733-4e74-9f16-a07bb6350240" };
  const customerId = "2d49cabb-da7a-46de-8ce8-052262c5bcdf";
  const token = createWhatsappDocumentToken(document, customerId, secret, now);
  const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
  assert.deepEqual(verifyWhatsappDocumentToken(token, secret, expiresAt - 1), {
    ...document, customerId, expiresAt: expiresAt / 1000,
  });
  assert.equal(verifyWhatsappDocumentToken(token, secret, expiresAt), null);
  assert.equal(verifyWhatsappDocumentToken(token, "another-secret", now), null);
  const [, signature] = token.split(".");
  const tampered = Buffer.from(JSON.stringify({ ...document, kind: "invoice", customerId, expiresAt: expiresAt / 1000 })).toString("base64url");
  assert.equal(verifyWhatsappDocumentToken(tampered + "." + signature, secret, now), null);
  assert.equal(readDocumentReference({ kind: "invoice", id: "../../other" }), null);
});

test("payroll PDF rendering requires a separate server-generated proof bound to its voucher token", () => {
  const employee = "2d49cabb-da7a-46de-8ce8-052262c5bcdf";
  const id = "be4e39ec-f733-4e74-9f16-a07bb6350240";
  const secret = "local-test-secret";
  const token = createWhatsappDocumentToken({ kind: "payroll_voucher", id }, employee, secret);
  const proof = createPayrollPrintProof(token, secret);
  assert.equal(verifyWhatsappDocumentToken(token, secret)?.kind, "payroll_voucher");
  assert.equal(verifyPayrollPrintProof(null, token, secret), false);
  assert.equal(verifyPayrollPrintProof(token.split(".")[1], token, secret), false);
  assert.equal(verifyPayrollPrintProof(proof, token, "other-secret"), false);
  assert.equal(verifyPayrollPrintProof(proof, token + "altered", secret), false);
  assert.equal(verifyPayrollPrintProof(proof, token, secret), true);
});

test("a challan or money receipt token stays bound to its document type and customer", () => {
  const id = "be4e39ec-f733-4e74-9f16-a07bb6350240";
  const customerId = "2d49cabb-da7a-46de-8ce8-052262c5bcdf";
  const secret = "local-test-secret";
  const now = Date.UTC(2026, 11, 5);
  for (const kind of ["delivery_challan", "money_receipt"] as const) {
    const reference = { kind, id };
    assert.deepEqual(readDocumentReference(reference), reference);
    const token = createWhatsappDocumentToken(reference, customerId, secret, now);
    assert.deepEqual(verifyWhatsappDocumentToken(token, secret, now), {
      ...reference, customerId, expiresAt: now / 1000 + 7 * 24 * 60 * 60,
    });
    const [payload, proof] = token.split(".");
    const grant = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    grant.kind = "invoice";
    const relabelled = Buffer.from(JSON.stringify(grant)).toString("base64url");
    assert.equal(verifyWhatsappDocumentToken(relabelled + "." + proof, secret, now), null);
  }
  assert.equal(moneyReceiptNumber("2026-12-05", id), "MR-20261205-BE4E39EC");
});
