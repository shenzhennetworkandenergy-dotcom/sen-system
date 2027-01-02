# Shenzhen quotations, sales and invoices

Admin Overview → Shenzhen Customers → RMB documents. Only a current primary SEN administrator can use the office workspace. An active linked SEN customer is required to copy a BDT quotation. Office contacts and website customers keep separate identities. The one-line customer enquiry tracker remains available.

## Local preview

Use a clean checkout without environment files, Node 24 and the locked npm dependencies. Run `node tools/waqia-connected/start.mjs --local --commerce`. The demo uses loopback services, disposable contacts and sample inventory. Open [the demo](http://sen.localhost:46301/) and select Open SEN Admin. The first browser test expects a fresh demo.

- Run `node tools/waqia-connected/check-commerce.mjs --local` with Chrome installed. An optional final argument specifies a local output directory for sample PDFs and a screenshot. The test links a sample customer through the real browser form, checks its identity after reopening, edits a 65-line draft, issues and converts it, records delivery and confirms a separate direct sale.
- Run `node --test tests/shenzhen*.mts tools/waqia-connected/*.test.mjs` for database and portal tests. The commerce tests attach a separate temporary price book and exercise rollback across both databases.
- The browser sends the same-origin form origin when linking a customer. Keep the strict origin, host, content type, session and role checks on the server.

## Office workflow

1. Configure the Shenzhen name, address and optional RMB bank details in Document settings. Confirmed and saved documents have a snapshot. Re-save open drafts to pick up changes.
2. Create a quotation or direct sale, select a customer and add up to 100 active SKUs. Copying from an existing SEN quotation starts a new draft for review. It imports item identifiers and quantities only. Review discounts, payment, delivery and validity separately.
3. Current published CNY prices are read from the Shenzhen price book. Missing prices permit drafts only. A changed price requires a fresh review. Issuing locks a quotation. Record acceptance before converting it. No action sends a message or registers a payment.
4. A sale is confirmed directly or created once by converting an accepted quote. Confirmation reserves stock and assigns a commercial invoice number. The web catalogue shows on-hand minus reserved. Record delivery once to reduce on-hand and clear reservations. Cancellation releases the reservation. A confirmed invoice retains its reference even if cancelled.
5. Search the register by reference, invoice number or customer. Open a document to print or save it as PDF. The document uses the Waqia mark, CNY amounts and Shenzhen terms. Receipts, receivables, refunds, profit reports and accounting entries are separate work.

## Release considerations

The customer form fix is independent of the new commerce flag. The commerce workspace requires the connected Waqia price book and the central office register. Production uses separate SQLite files. Only the central admin service opens both. The office register stores document snapshots, counters, issuer and event log. The stock database adds a reserved column and keeps price revisions. Multi-file writes require rollback journals and FULL synchronization. Verify both paths, service ownership, backups of a consistent pair and restore procedures before release.

After local approval, GitHub PR and merge, obtain separate deployment approval and confirm operator availability. During the approved release use the merged revision and run `node scripts/migrate-shenzhen-commerce.mjs --upgrade-office-and-portal` as the dedicated service user while writers are stopped. It validates the existing files and performs the additive upgrade in one transaction. Set `SEN_SZ_COMMERCE=office-v1` on the central admin service after migration. Verify the admin screens and storefront quantities without creating live samples. Leave the feature disabled if either register is unavailable.

To pause new commerce operations, disable the commerce flag and retain the reservation-aware price-book code. Settle outstanding reservations or reconcile both registers before any rollback to a version unaware of reservations. Preserve all records and backups.
