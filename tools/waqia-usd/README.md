# Waqia USD storefront review

## Central admin USD customers and quotation drafts

In a fresh checkout with Node 24 and no environment files, run `npm ci`, `npm ci --prefix tools/waqia-usd --ignore-scripts`, and `node tools/waqia-usd/prepare-vendor.mjs`. Use `node tools/waqia-connected/start.mjs --local --usd-office`. Open [the local demo](http://usd.localhost:46331/) in Chrome and choose **Open SEN Admin**. This creates a temporary test environment on the local machine. Each restart begins a fresh register. While it runs, use `node tools/waqia-usd/office.check.mjs --local <output-folder>` to create and verify the two-product sample and save its PDF. Unit checks run with `node --test tests/waqia-usd-office.test.mts`.

The **Waqia USD** group belongs to central SEN administrators. Use **USD Customers** to create a contact or select a customer through **Import from SEN** → **Add to Waqia USD**. Review country and contact details, then confirm the copy. Changes stay in the USD register. **Create USD Quotation** reads the product master and USD price book. Reopen a saved draft to view, print or download its PDF. Drafts keep their original products, recipient and prices. Saving a draft has no inventory, invoicing, payment or email effect.

For a future approved release, the USD price book must already exist. Provision the separate private `usd-office.sqlite` using `node scripts/migrate-waqia-usd-office.mjs --portal` as the portal service user from the released build, include the register in backups, and enable `SEN_WAQIA_USD_OFFICE=admin-v1` on the central SEN application only. PDF export uses the existing SEN Chromium renderer and the approved USD logo staged during the Waqia build. The public hostname has no access to the office routes.

For the production build and its separate local rehearsal on ports 46565 and 46566, see the [USD site release guide](../../deploy/waqia-usd/README.md). The older review below also supports testing price sheets locally.

From the SEN repository root install the isolated renderer with `npm ci --prefix tools/waqia-usd --ignore-scripts`. Start the review with `node tools/waqia-usd/start.mjs` and open [the storefront](http://127.0.0.1:46455/). The node process listens only on IPv4 loopback. Stop it with Ctrl+C.

The local fixture in `local-data/items.json` holds a snapshot of public SEN product slugs, English names, descriptions, category keys and reviewed photo filenames. The reviewed originals are in `local-data/photos`. This folder is ignored by git. A fresh checkout needs its own reviewed catalogue snapshot. The preview reads the local files and a selection of Waqia English content. The slideshow reads the published category order, IDs, English titles and taglines from SEN's public Waqia feed. It uses the public Products category filter for links to local product snapshots. The open browser checks for changes every 15 seconds. The last successful publication in `local-data/categories.json` is available during outages. Categories without local products still have a page. New categories without a dedicated scene show a rotating Waqia parcel.

Each slide defaults to eight seconds. The grid control opens the category list. Use the arrows, keyboard or swipe to navigate. Animation pauses off screen, behind a dialog or in a hidden tab. A reduced motion preference starts paused. The WebGL scenes are product illustrations, with a CSS cube for unsupported devices. No new online image is published automatically.

Use [the price preview](http://127.0.0.1:46455/review.html) to download and import the CSV template. Keep each product ID intact and enter positive USD amounts with up to two decimal places. Blank prices display “Request USD price”. The list and draft quantities are local to the browser. The print action uses the browser print dialog. No customer details are persisted.

Run `node --test tools/waqia-usd/prices.test.mjs` to check price imports. With Chrome and playwright-core installed, run `node tools/waqia-usd/check.mjs` while the preview is running to check the catalogue, image loading, navigation, quotations and a price import in a disposable browser context.

Run `node tools/waqia-usd/showcase.check.mjs` for a 30-category browser test with simulated publications, toggles, mobile input and graphics fallback. Run `node --test tools/waqia-usd/source.test.mjs` for feed normalization checks.

## Public product details

Quotation links keep the existing `#product/<slug>` format. Opening one requests `/catalog.json?product=<slug>` through the same public route as the catalogue. The product must still be active, visible and in an eligible category. The listing stays compact. The detail response carries the English description with restricted formatting, structured specifications and public product information. Prices still come from the USD price book. Photos still require the existing review.

For local checks, an item in the ignored snapshot can also include `sku`, `model_number`, `description`, `specifications`, `manufacturer_part_number`, `country_of_origin` and `serial_tracking_required`. To preview saved sample prices, pass `reviewPrices: false` to `startPreview` and provide each amount in `usdCents`. The default review uses the browser's price sheet. Use public sample content only.

## Category slide editor

Open [Public Website](http://127.0.0.1:46456/admin/website) and choose **Waqia USD · Category slides**. The editor uses the same HTML, WebGL renderer, presets, field validation and draft transitions as the SEN routes. Select a category and change the display mode, scene, loops, seconds or English fields. Upload a reviewed product image with no people. Save a draft, then choose **Apply locally** and **View website**. A blank text field inherits the default. Restore previous undoes the last publication for that category. Reset to defaults prepares a draft that follows the SEN category again.

Install the root dependencies for Sharp as well as the isolated renderer. The review server prepares the local Three.js modules automatically. For a separate Next build, run `npm ci --prefix tools/waqia-usd --ignore-scripts` and `node tools/waqia-usd/prepare-vendor.mjs` before building. The generated browser modules and license belong in the public build output. The SEN editor uses the existing Waqia editor permission and the dedicated USD slide migration. The storefront reads the published projection at `/api/waqia-usd`. Category identity and order come from the active SEN categories. No changes are written to those categories.

The loopback editor is a standalone local review without a SEN login. Its only writes are to the ignored `local-data/slides.json` and its temporary file. The local catalogue and category cache remain separate. The public preview port rejects writes. Do not expose either review port externally. Customer imports, stock, payments, pricing and the RMB website are outside the editor.

Run `node --test tools/waqia-usd/*.test.mjs` for state and input tests. Run `node tools/waqia-usd/editor.check.mjs` with the local fixtures present for a disposable editor and storefront check on ports 46458 and 46457.
