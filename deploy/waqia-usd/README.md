# Waqia USD public site

The SEN app serves the English catalogue on the exact host `waqia.sen.com.bd`. Its separate Caddy site block targets the central SEN app. Check the port against the active SEN upstream before import. The existing RMB site at `shenzhenwaqia.sen.com.bd` keeps its own site block and portal. Keep review ports private.

## Release preparation

Use the verified merged GitHub revision after local review and separate live approval. Install the locked root dependencies as for the main SEN service. Install the isolated renderer with `npm ci --prefix tools/waqia-usd --ignore-scripts`, then run `npm run build:waqia-usd` with the regular SEN build settings. This stages the five public browser files and the locked Three.js modules and licence before the Next build. Include the prepared public directory with the release. Never ship local-data, test databases, or either review server. The existing slide migration from PR 165 must be present. This change needs no new migration.

1. Check the candidate locally under the exact USD Host header, including the entry page, scripts, styles, font, /catalog.json, /api/waqia-usd and a sample published product image. Compare slide order, IDs and settings with the central public endpoint. Confirm that the USD host rejects the editor, management endpoint, accounts, writes and checkout.
2. Validate Caddy with the separate site.caddy block. Preserve the prior configuration and previous app release. Configure the approved DNS record for waqia only, check certificate issuance and HTTPS and verify the site externally. Do not redirect the USD host to the RMB service.
3. Check the central admin's View website link, verify the intended category, then compare the mobile, desktop and product pages. Verify SEN and the RMB site independently. If a check fails, withdraw the new host and restore the prior configuration and app release. No business records need to be changed.

## Data and limits

The USD site reads published slides and active, publicly visible, unarchived products. Category changes are checked on visibility and at 15-second intervals. The product catalogue is fetched at page load with a 30-second cache. Product photos require both public eligibility and a match to a reviewed file digest. New products can appear as text first. Review product-only photos offline before regenerating the manifest with `node tools/waqia-usd/review-photos.mjs` and inspect the diff. Never publish signed storage URLs or review files.

The separate USD price sheet is pending. Public visitors see Request USD price and can prepare, print, or email a quotation request. No exchange-rate conversion, checkout, payment, customer import or stock update is performed. Browser price imports remain confined to the original price review.

## Local rehearsal

With the local public catalogue snapshot and reviewed files available, build using the existing synthetic build settings and stop the synthetic service after the build. Run `node tools/waqia-usd/rehearse.mjs` from the repository root. The storefront at http://127.0.0.1:46565/ uses the production Next build on 46567 with the real host header. A local read-only data adapter on 19092 supplies public sample records. The editor at http://127.0.0.1:46566/admin/website/waqia-usd uses the same UI and transitions with isolated file persistence. It does not use a live login or the production database.

Run `node --test tools/waqia-usd/*.test.mjs`. On a fresh local rehearsal, run `node tools/waqia-usd/storefront.check.mjs` for the isolated draft, publication, automatic refresh, restore, timing, mobile and photo checks. Never run this test against production.
