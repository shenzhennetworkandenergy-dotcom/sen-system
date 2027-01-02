# Waqia USD storefront review

For the production build and its separate local rehearsal on ports 46565 and 46566, see the [USD site release guide](../../deploy/waqia-usd/README.md). The older review below also supports testing price sheets locally.

From the SEN repository root install the isolated renderer with `npm ci --prefix tools/waqia-usd --ignore-scripts`. Start the review with `node tools/waqia-usd/start.mjs` and open [the storefront](http://127.0.0.1:46455/). The node process listens only on IPv4 loopback. Stop it with Ctrl+C.

The local fixture in `local-data/items.json` holds a snapshot of public SEN product slugs, English names, descriptions, category keys and reviewed photo filenames. The reviewed originals are in `local-data/photos`. This folder is ignored by git. A fresh checkout needs its own reviewed catalogue snapshot. The preview reads the local files and a selection of Waqia English content. The slideshow reads the published category order, IDs, English titles and taglines from SEN's public Waqia feed. It uses the public Products category filter for links to local product snapshots. The open browser checks for changes every 15 seconds. The last successful publication in `local-data/categories.json` is available during outages. Categories without local products still have a page. New categories without a dedicated scene show a rotating Waqia parcel.

Each slide defaults to eight seconds. The grid control opens the category list. Use the arrows, keyboard or swipe to navigate. Animation pauses off screen, behind a dialog or in a hidden tab. A reduced motion preference starts paused. The WebGL scenes are product illustrations, with a CSS cube for unsupported devices. No new online image is published automatically.

Use [the price preview](http://127.0.0.1:46455/review.html) to download and import the CSV template. Keep each product ID intact and enter positive USD amounts with up to two decimal places. Blank prices display “Request USD price”. The list and draft quantities are local to the browser. The print action uses the browser print dialog. No customer details are persisted.

Run `node --test tools/waqia-usd/prices.test.mjs` to check price imports. With Chrome and playwright-core installed, run `node tools/waqia-usd/check.mjs` while the preview is running to check the catalogue, image loading, navigation, quotations and a price import in a disposable browser context.

Run `node tools/waqia-usd/showcase.check.mjs` for a 30-category browser test with simulated publications, toggles, mobile input and graphics fallback. Run `node --test tools/waqia-usd/source.test.mjs` for feed normalization checks.

## Category slide editor

Open [Public Website](http://127.0.0.1:46456/admin/website) and choose **Waqia USD · Category slides**. The editor uses the same HTML, WebGL renderer, presets, field validation and draft transitions as the SEN routes. Select a category and change the display mode, scene, loops, seconds or English fields. Upload a reviewed product image with no people. Save a draft, then choose **Apply locally** and **View website**. A blank text field inherits the default. Restore previous undoes the last publication for that category. Reset to defaults prepares a draft that follows the SEN category again.

Install the root dependencies for Sharp as well as the isolated renderer. The review server prepares the local Three.js modules automatically. For a separate Next build, run `npm ci --prefix tools/waqia-usd --ignore-scripts` and `node tools/waqia-usd/prepare-vendor.mjs` before building. The generated browser modules and license belong in the public build output. The SEN editor uses the existing Waqia editor permission and the dedicated USD slide migration. The storefront reads the published projection at `/api/waqia-usd`. Category identity and order come from the active SEN categories. No changes are written to those categories.

The loopback editor is a standalone local review without a SEN login. Its only writes are to the ignored `local-data/slides.json` and its temporary file. The local catalogue and category cache remain separate. The public preview port rejects writes. Do not expose either review port externally. Customer imports, stock, payments, pricing and the RMB website are outside the editor.

Run `node --test tools/waqia-usd/*.test.mjs` for state and input tests. Run `node tools/waqia-usd/editor.check.mjs` with the local fixtures present for a disposable editor and storefront check on ports 46458 and 46457.
