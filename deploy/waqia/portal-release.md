# Shenzhen Waqia release candidate after PR 156

PR 156 is a local preview. The candidate now builds on PR 157 (9354f9c7), matching the latest observed active release. Do not downgrade Al Attara checkout. The storefront and HQ must run the **same reviewed follow-up commit**. Keep the current site and release available throughout preparation. The templates in this folder are inactive.

## Storage boundary

- The branch must not run migrations on the existing ERP or customer databases. Keep the current office contact register, existing records, snapshots and timers intact. Retain the original Office contacts view. The Website customers view uses a separate, initially empty store. Never import or claim contacts by matching email.
- The SQL in PR 155 creates a tracking table, adds a foreign key to the existing delivery table, enables row security and changes grants on the new table. It is not an idempotent migration. An isolated rehearsal does not authorize its use on the VPS. If the table is absent, the unmodified PR 156 delivery reader cannot use its embedded relation.
- The later read-only check against the active PR 157 release found the PR 155 migration recorded once, the expected seven columns, row security enabled, the service permissions in place and ordinary roles denied direct reads. It also confirmed the PR 157 function and migration record. Preserve both. There is no memory fallback, new Postgres migration or replay step. Stop if the prerequisites differ on a later check.
- Registration, sessions, branch prices, price revisions and quotation requests go into the new dedicated portal register only. A normal staff product save still uses the standard SEN master product workflow. Separate price updates do not write to the master. There is no automatic conversion, payment, inventory reservation or ledger posting.
- The new profile and pricing controls are opt-in. Both services require SEN_SHENZHEN_CUSTOMERS=central-admin, SEN_WAQIA_CONNECTED=portal-v1 and the same private SEN_WAQIA_CATALOG_KEY (32 random bytes encoded as hex). Never set SEN_SHENZHEN_TEST_DIR. The catalogue endpoint is for server requests to 127.0.0.1:13101 only. Never expose its key in public configuration or the browser.
- Keep the branch process environment separate. Supply dedicated SEN_CUSTOMER_EMAIL_CODE_KEY and SEN_CUSTOMER_PIN_KEY values, distinct from each other and the catalogue key, each 32 random bytes encoded as hex. Keep these stable and backed up in approved secret storage. Supply the approved sender via SEN_CUSTOMER_EMAIL_FROM, authenticated host, port, user and password via SEN_CUSTOMER_EMAIL_SMTP_HOST, SEN_CUSTOMER_EMAIL_SMTP_PORT, SEN_CUSTOMER_EMAIL_SMTP_USER and SEN_CUSTOMER_EMAIL_SMTP_PASSWORD. Use 465 for TLS or 587 with mandatory STARTTLS. Never pass the ERP service credentials to this process. Do not run the local launcher, simulated mail or local fixture users in production.
- The portal uses HTTPS-only host cookies, a five-minute initial challenge, a reusable PIN per the SEN workflow, temporary lockouts, and eight-hour sessions. A verified reset or archived account invalidates prior sessions. Keep the site proxy responsible for replacing the client-address header.

## Local acceptance

Use isolated fixtures without any real .env files or live customer data. From the repository root, run the existing standalone suite, TypeScript and ESLint, then run the following checks.

```
node --test tools/waqia-connected/*.test.mjs
node tools/waqia-connected/check-155.mjs
```

The SQL check starts a network-disabled disposable postgres:17-alpine with an empty memory filesystem. The container is the only database target. It runs the exact migration against the original courier parent definition and sample rows.

Build HQ with the synthetic CI service at 127.0.0.1:19092, synthetic keys from the CI workflow and npm run build. Build the separate shop from the same source tree without loading any live environment. Use Node 24.18 and the locked dependencies.

```
node tools/waqia-connected/prepare.mjs --assets
node node_modules/next/dist/bin/next build tools/waqia-connected --webpack
```

On Linux, mount the candidate with both build outputs and matching Linux dependencies read-only at /work inside an isolated node:24.18.0-bookworm container. Run as uid 1000, with networking disabled, a writable temporary /tmp and a fresh tmpfs at /var/lib/sen-erp owned by that uid. Never mount an existing data directory. From /work run `node tools/waqia-connected/rehearse.mjs --include-off`. This tests the production builds with an offline TLS mail sink, a synthetic SEN session, an isolated catalogue and a new temporary register. Retain the test summaries.

## Before any cutover

1. Obtain local approval, push a follow-up PR, complete all checks, merge and verify GitHub's exact revision. Obtain separate deployment approval and confirm private SSH and sudo availability. Recheck the live commit, resources, Caddy configuration, service bindings, mail availability, tracking table and grants, database version and all intervening releases. Stop on unexpected drift.
2. Confirm space for the build, backups and rollback without cleaning any unrelated files. Back up and verify recovery for the current app, configuration, existing databases, contact register and all affected sites. Preserve the previous Caddy site block. No live migration, bulk import, backfill or manual record changes are part of this plan.
3. Prepare an inactive candidate from the merged GitHub revision. Build only in the new release. Confirm both services have access to the dedicated portal directory and only the intended application has access to the current databases. Review the unit template against actual account, mount policy and release paths. The storefront does not require a database service credential. Use service-readable protected environment files.
4. After dedicated storage creation is explicitly approved, run `node tools/waqia-connected/prepare.mjs --create-empty-portal` as the service account with SEN_WAQIA_CONNECTED=portal-v1, on first setup only. It refuses an existing directory and never upgrades a database. The path is /var/lib/sen-erp/waqia-portal-v1. Set up encrypted, access-controlled, SQLite-consistent snapshots and test restoration in isolation before accepting customer records. Do not substitute the old register or depend on its existing timer.
5. Check the inactive services, approved mail sender and actual TLS delivery to an authorized test recipient before offering login. Confirm existing BDT customer pages, courier timeline, other websites and admin workflow. Verify the intended listings, prices, categories, images and published Waqia content. New listings start empty and require explicit admin publication. The example service binds 127.0.0.1:13102. Validate the entire combined Caddy configuration before any switch. Keep /api/waqia and /waqia/* on the existing read-only upstream.
6. Only after a separately approved switch, verify the live customer and administrator paths and observe errors, mail delivery, disk and service health. If checks fail, restore the previous site block and prior verified HQ release. Stop portal writes, retain the new register and keys, and reconcile any accepted activity. Never overwrite either customer store.
