# Shenzhen Waqia public website rollout

This is part of the SEN application. Use the reviewed SEN release and the
existing SEN service, authentication, business categories and database. No
separate ERP, demo login, development server or preview database is deployed.

1. Compare the live revision with the base of the reviewed commit. Check the
   GitHub diff, CI, `node --test tests/waqia-website.test.mjs`, and the release
   gate before rollout. Back up the active service, Caddy configuration and
   database. Check that the new migration number and objects are unused.
2. Apply only `supabase/migrations/202612200001_waqia_website.sql` through
   SEN's normal migration process. It commits an empty grant list and one
   website row. Before any administrative edits the app serves the reviewed
   initial publication. Existing SEN categories control the slides. Only an
   explicitly designated active central admin should receive a profile row
   in `waqia_website_editors`. Set `can_manage_identity` only for the designated
   super admin. Never bulk-grant all admins or provide a client-side role.
3. Build with SEN's normal server configuration. Keep the complete
   `public/waqia` and `public/waqia-editor` directories in the release.
   Include system sans-serif fonts for the server watermark renderer.
   With multiple workers set the same private `WAQIA_PREVIEW_SECRET` on
   each worker. A single process generates a temporary key when unset.
   An unsaved license upload must then be reselected after a restart.
4. Check the candidate over loopback with the requested Host. The homepage
   and /api/waqia should return 200, with live category order and no draft.
   The branch domain should return 404 for the admin page and manage API.
   Confirm the normal SEN homepage, admin login, accounts portal and downloads
   remain available. Keep existing unrelated service settings and files.
5. Match the upstream in `site.caddy` to the existing loopback server, verify
   no conflicting site block, and load this one site block using the server's
   existing Caddy configuration. Validate the entire config before reload.
   Serve only the three allowed paths under shenzhenwaqia.sen.com.bd. Check
   DNS, automatic TLS, HTTP redirect, certificate name and HTTPS responses.
6. On the main SEN host, use Public Website → Shenzhen Waqia. Check an
   authorized editor, an unauthorized account and the separate identity
   permission. Verify preview, upload, undo and publication using test data
   only in isolation. License images must be uploaded via Replace license.
   Only the reduced watermarked image is public. Screen capture is possible.
   No original license or banking documents belong in the repository.

If checks fail, restore the previous service and Caddy configuration,
validate and reload, then repeat the SEN health checks. Retain the additive
tables and history. Correct schema problems with a reviewed forward migration.
Do not expose an unrelated default website under the branch hostname.
