# Shenzhen branch pilot

Only for an isolated local SEN worktree at commit `7f0956a04b248b8091e6a3d26da7ba1d8000980d`.
This is a test harness. It has no production entry point and does not connect to any ERP database.

From the worktree root with Node 24 and the locked dependencies installed, run

```sh
node tools/branch-pilot/start.mjs --local
```

If port 46180 is already used by a private preview, use
`node tools/branch-pilot/start.mjs --local --desktop` and open
[the desktop test inbox](http://127.0.0.1:46181/?view=login&lang=en&account=hq).
Both modes bind only to 127.0.0.1. The desktop process has its own session
cookie and temporary sample data. Request a new demo code in that window.
Use separate worktrees for concurrent local Next development servers.

Open [the preview](http://127.0.0.1:46180/) or [the test inbox](http://127.0.0.1:46180/?view=login&lang=en).
Use separate profiles to simulate concurrent customers and headquarters. Select an example address, request a code and confirm the code printed in the local inbox. This is a role simulator. No real authentication, mail delivery, payment or production access is provided.

- `buyer@example.test` requests quotes and can accept a quote, place an order from a cart or release a pending reservation. The second customer cannot access those orders.
- `sales@example.test` issues a quote, receives a test purchase or dispatches a reserved order in Shenzhen.
- `hq@example.test` can compare stock, set manual prices under Product Entry, and edit the local version of Public Website.
- `web@example.test` exercises limited website permissions, without pricing, sales or identity controls.
- Switch accounts using the current address at the top. Test sessions expire after eight hours. All profiles on this machine share one disposable, in-memory SQLite pilot database. Restarting the local Next process discards every demo record. Do not enter sensitive data.
- Open Sites to filter by country, inspect business and website IDs, and select Customize. Under Linked records choose customers, websites or products. Pick two records and verify the proposed members before entering a reason and confirming. Undo preserves the source records and restores any earlier groups.
- A buyer signs in for a particular site. The same email used on another site requires a separate code. The first verified sign-in creates a site-specific customer and a unique central profile number. The central number and links are visible only to the simulated central role. No grouping confers permissions. Only listings of the same central product may be linked.

The pilot reuses the SEN WebsiteHero, BusinessOrbit and their styling, stock status and inventory search, quotation state checks, the Waqia publication model, category mapping and license watermark pipeline. The category list is a point-in-time public snapshot. Product IDs are Waqia publication IDs, not a verified mapping to ERP variants. The prices, stocks and account assignments are examples. Website uploads and transactions exist only in the local process.

Ten countries have fifteen sample websites across fourteen business units. Seven websites support simulated transactions, including the additional medical, textile and wholesale examples. There are no new domain assignments. Every website has its own layout, colors, headline, motion, contact fields, imagery, About and news content. The original Waqia header and watermarked license controls are retained. Rollback restores a previous site to a draft, which still needs explicit local publication.

Run the pilot and Waqia tests without database credentials

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tools/branch-pilot/pilot.test.mjs tools/branch-pilot/sites.test.mjs tests/waqia-website.test.mjs
```

The production integration is on hold. Do not deploy this harness. Reconcile the running VPS revision, applicable route configuration, version registries and legal-entity decisions before designing a persistent adapter. Preserve every existing database and migration. A real identity provider, per-branch policies, durable concurrency controls, accounting, serials, payments, refunds, exports and cross-office transactions still require review and testing.
