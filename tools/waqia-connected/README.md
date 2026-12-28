# Shenzhen Waqia and SEN local integration

This is an isolated development workspace based on SEN revision `a8b0bb25` (PR #154). It reuses the SEN dashboard, product forms, sign-in layout, customer PIN and email functions, Shenzhen customer register and quotation workflow. It keeps the original preview on its own port.

## Run locally

Use Node 24 and the repository dependencies in an isolated checkout without environment files. Run from the SEN repository root.

```
node tools/waqia-connected/start.mjs --local
```

Each start provisions a **new** disposable register in a temporary directory. It creates a fresh in-memory SEN catalogue and HQ test users. Do not supply customer data or live credentials. The launcher binds loopback ports 46300–46304, creates fresh keys and points all data and mail services at the local fixtures. Anyone with local access can open the temporary test inbox and demo administrator. Stop the launcher when finished. Restarting starts an empty session and does not reconnect to past temporary registers.

1. Open [SEN Admin](http://sen.localhost:46301/) and choose **Open SEN Admin**. In the same browser open [Shenzhen Customers](http://sen.localhost:46300/admin/branch-customers) and select **RMB pricing**. The first item is NET-001. Also see the [central product form](http://sen.localhost:46300/admin/products/new).
2. Enter a CNY price and quantity and select **Published**. Simple items support Shenzhen settings at creation. Edit individual variants in the pricing panel after saving the master. Branch publication is opt-in. A missing or expired price cannot fall back to BDT. Independent quantities indicate available units for quoting and do not post or reserve inventory.
3. Open the [Chinese storefront](http://127.0.0.1:46302/) or [English product search](http://127.0.0.1:46302/products?lang=en&q=NET-001). Select **Request a Quote** and sign in with a fresh address such as `buyer@example.test`. Open the [local inbox](http://127.0.0.1:46304/) for the four-digit PIN. First verification must occur within five minutes. Reuse that PIN when returning, or use **Reset PIN**. Only test addresses are accepted. Existing manually recorded contacts cannot be claimed by matching email.
4. Submit a quantity of two at the sample CNY 280 unit price. Check CNY 560 in **My Dashboard**. Find the test address under **Shenzhen Customers** and match the reference. Approve and issue it there, then reload the customer dashboard. Each SKU has its own quotation. For testing, the expiry is seven days from the Shanghai calendar date or the listing end date, whichever comes first. Changing a price does not rewrite a saved quote.
5. Log out, sign back in, then archive the temporary contact from HQ and verify session revocation. Restoring the contact requires a fresh login.

## Checks

```
node --test tools/waqia-connected/connected.test.mjs
node tools/waqia-connected/check.mjs --local
npm run test:standalone
```

The second command requires the running isolated launcher. It creates a test product and test customer, checks distinct CNY and BDT values, changes the temporary listing, verifies stale submission rejection and duplicate handling, hides that test listing, tests approval, issue, PIN login, archive and restore. It leaves the test history for inspection. To compare with features off, start `node tools/waqia-connected/start.mjs --local --off` in another isolated copy with its own Next build directory and use [the baseline admin](http://sen-sz-off.localhost:46311/). Do not run two Next development instances in one checkout.

## Preservation and limits

The HQ application reads synthetic Supabase-compatible responses for the local product master, staff identities and permissions. The two local servers use the same new disposable Shenzhen register. The central catalogue endpoint only exposes active, public, branch-published listings and requires a server key. The branch name, prices, quantity and quotation history stay separate from HQ prices and financial records. Local example imagery and descriptions remain preview content. No migration, schema change, backfill, or write to an existing database is included.

The connection defaults to off. The separate production candidate and storage policy are documented in [the release guide](../../deploy/waqia/portal-release.md). The earlier #153 deployment record is historical. Recheck the actual VPS revision before any rollout. Real email delivery, existing customer association, production permissions, catalogue coverage and storage require validation in a separately approved environment. Preserve the existing store and databases when designing that connection. There is no payment, order posting, warehouse reservation or accounting posting in this preview. The full ERP and production rollout require separate checks and approval.
