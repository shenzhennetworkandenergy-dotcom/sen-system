# Shenzhen Waqia local storefront and sign-in

Run `node tools/waqia-preview/start.mjs --local` from the repository root with the SEN dependencies installed. Visit [the local site](http://127.0.0.1:46200/). Run `node tools/waqia-preview/check.mjs` in another terminal while it is running. Stop the launcher when finished. Start again to clear the in-memory test accounts. Close the preview tab to clear tab-local cart and quotation drafts.

- A visit to the root opens Simplified Chinese. Select English in the header or on the sign-in card. Use an address ending in `@example.test`, e.g. `buyer@example.test`. The PIN appears beneath the form. Returning customers can use the reminder link.
- The staff samples are `admin@example.test` and `employee@example.test`. The preview shows the sample password at the password step. Never enter real account details.
- The storefront uses the SEN hero, orbit, header styles, sign-in form, sign-in actions, session reader and logout. The nine category IDs, CNY prices and quantities are local pilot data. Contact and company content come from the Waqia starter publication. The app download and HQ links go to the main public SEN website.
- The launcher runs a separate development app on loopback, with fresh keys and in-memory substitutes for auth, mail and profile data on ports 46201 and 46202. It rejects environment files in this preview folder. The test inbox, credentials and fixtures are exclusively for local testing. Do not serve this app or these endpoints through a public reverse proxy.
- The session landing pages demonstrate roles. Quotes are local drafts. Neither production account linking, password recovery, payment, live inventory nor central website publication is enabled by this preview.

## Preservation and future release

The baseline is SEN main `d6ba4c8c` (PR #153). The production Waqia host still uses its existing public-only routing. No existing DB, migration or deployment files are modified. Central portal membership alone does not authorize Waqia access. Before any cutover, establish verified Shenzhen-specific customer membership and account provisioning, hostname and cookie isolation, authorized publication and pricing, and test the branch end to end. Never route production traffic to these fixtures. Local review, GitHub PR and a separate release approval are required.
