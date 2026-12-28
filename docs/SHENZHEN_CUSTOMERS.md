# Shenzhen Customers in SEN Admin

## Scope

Open Admin Overview → Shenzhen Customers or the entry under Administration. Only an active, unarchived SEN primary administrator signed into the admin portal on the central SEN host can enter. A central admin can use the same session for Users and Shenzhen Customers. The Waqia storefront and the desktop preview have no access to these routes.

The register starts empty. Use **Add customer** for a new Shenzhen contact. To link an existing customer, open **Users**, select an active customer, choose **Add to Shenzhen**, check the proposed details and confirm. Reopening an existing link opens the branch profile, including archived contacts. The branch stores a contact snapshot and the selected SEN ID. Linking does not change credentials, grant a portal role or synchronize edits back to the SEN profile. No automatic import, public sign-up, cross-site matching or demo data is included.

A customer can have a business label selected from active SEN business categories. The site is fixed to `CN-SZ-WAQIA-01` on the server. A category is a label within this one site. It does not authorize access to any other business site.

Search, follow-ups, archive, restore, quotation status and activity are specific to this register. Follow-ups and expiry use Asia/Shanghai. Enter CNY unit prices explicitly. The application stores integer fen and uses SEN quotation transitions. Marking an offer issued or recording a response is manual. An order reference is a note about an existing transaction. These actions send no email, invoice or payment, post no sale and change no stock. Archive is reversible and preserves activity.

## Local verification

Use an isolated checkout with Node 24, disposable data and a read-only synthetic SEN service. Never supply live credentials to a test server. Run `npm run test:standalone` or `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/shenzhen-customers.test.mts` for the focused checks, then check types, lint and the production build with the project's synthetic CI service.

- With the switch absent, check Admin Overview and Users. Both the page and update route must return 404 and the shortcuts must be absent.
- With the local switch enabled, use two simulated central admins. Check manual creation, linking, reopening, a second edit from an out-of-date page, notes, filtering, archive and restore. Confirm that customer records render after a full reload.
- Try CNY 280 × 2. Check the CNY 560 total, expiry, review, order reference and isolation from a second contact.
- Check disabled accounts, employees, customer sessions, wrong hosts and unrelated origins. They must never get branch data. Check that the central data service receives no business writes.

## Release and storage

Keep `SEN_SHENZHEN_CUSTOMERS` unset by default. This is a single-host feature using a new private SQLite file controlled by SEN. It has no migration for any existing database. Do not run a migration, modify existing access rules, copy test files or seed customer records for this change.

1. Show the local result and obtain the owner's approval before pushing. Complete the PR and merge on GitHub. Record the merged commit, compare it to the last verified VPS release and check for unrelated changes. Obtain separate approval for the exact live release and confirm availability for private SSH and sudo prompts.
2. Build only the verified merged GitHub source. Confirm existing backups, free space, service identity, Node 24 built-in SQLite support and rollback target before activation. Verify the previous route set and launch the candidate with the switch off. Never patch a live release or use a local-only source archive.
3. For first activation only, provision a new private directory `/var/lib/sen-erp/shenzhen-customers` outside the source, releases, web root and uploads. It must be owned by the dedicated non-root SEN service account with mode 0700. If a file already exists, stop first-time initialization and verify its identity and backup. Never replace a file. When service hardening restricts writes, allow only this new directory in addition to existing paths.
4. From the verified release source, as the service account, run `node scripts/init-shenzhen-customers.mjs --create-empty` once. The exclusive create requires a new file. Confirm `customers.sqlite` is private (0600). If initialization fails, keep the feature off and investigate. Web requests must never provision storage.
5. Configure protected, consistent backups of the new file via the SQLite online backup API, with an isolated restore check. Do not log customer details, put them in Git or place backups in public folders. Each release must use the same private directory on the same host.
6. Set `SEN_SHENZHEN_CUSTOMERS=central-admin` for the authorized SEN service only. Leave `SEN_SHENZHEN_TEST_DIR` unset. Verify the candidate, central admin menu, read-only list, public site, Users and existing workflows. Check access denial outside the central admin portal. Do not create live test customers or quotations. After switching traffic verify the running commit and service health again.

For rollback, remove the switch and reload the service through the normal release procedure. If needed, route back to the verified previous release. Preserve the register and its backups. Do not reverse any prior SEN migration.
