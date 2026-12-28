# Steadfast tracking

In Steadfast, open **Tools → API** to create a named API Key and Secret Key for SEN. Set `STEADFAST_API_KEY` and `STEADFAST_SECRET_KEY` in the SEN server environment. The server uses these values to read tracking history by merchant invoice.

After the tracking release is approved and deployed, open **Tools → Webhook** in Steadfast and set the callback to the SEN site's HTTPS address followed by `/api/webhooks/steadfast`. Generate a dedicated random token of at least 32 characters and enter the same value in Steadfast's bearer token field and the server's `STEADFAST_WEBHOOK_TOKEN` environment variable. If the panel offers an event selector, enable delivery status and tracking updates. The callback accepts POST requests and validates the Authorization header before recording updates.

## Optional automatic booking

Apply `202612170002_steadfast_parcel_booking.sql` after the tracking migrations and before starting the matching app version. Automatic requests are disabled by default. Set `STEADFAST_BOOKING_MODE=demo` only on the development server with local Supabase on a loopback address. This creates simulated codes and marks the label and the buyer's view as demos. Use a separate local database with fictional orders and no live secrets.

To enable real requests in a production runtime, configure the two server keys above, set `STEADFAST_MERCHANT_ID` for the label, and explicitly set `STEADFAST_BOOKING_MODE=live`. To stop new automatic requests, unset that mode and restart the app. Existing bookings and manual handoff remain available. The PDF route uses the same local Chromium and loopback render origin as the delivery challan.

After Stock Out, the assigned employee with active warehouse access and the release permission opens the pending task in **My Work**, checks the recipient and items, enters the packed weight and selects **Generate Steadfast Parcel**. Each verified, fully paid EPS order uses its own order number as invoice and zero COD. The weight is included in the note and label. The [courier API](https://github.com/steadfast-it/SteadFast-Laravel-Package#orders) returns a tracking code and numeric consignment ID. The buyer sees **Booked · Awaiting handoff**. The employee can copy the code or print the SEN-generated 100 × 150 mm PDF. Both the Code 39 and QR symbols contain the consignment ID. Confirm acceptance with Steadfast using an authorized test parcel before operational use. Select **Confirm handoff** only after physical transfer.

If the carrier response is missing or ambiguous, SEN keeps the invoice reserved. Never retry by creating another consignment. An administrator should check the exact invoice, recipient and zero COD in the Steadfast portal. After two minutes, refresh the admin order page and link the verified existing consignment ID and tracking code. If no parcel is found, contact Steadfast to verify the outcome before any intervention.

## Manual booking

In SEN, the assigned employee opens **My Work**, confirms packing using **Mark packed**, and prints or downloads the delivery challan from the task. When booking in Steadfast, use the SEN order number shown in the handoff form as the merchant invoice or reference. After Stock Out and handover, save the tracking code or official link. Include the numeric consignment ID if available. A matching webhook can fill in the ID. SEN displays its handoff and the courier updates on the customer's order page.

Use one authorized test consignment to compare the buyer's timeline with the Steadfast tracking page. For localhost testing, send sample webhook payloads to the local callback with a local-only token. Keep live keys and the production webhook token in server configuration.


## Customer tracking and recovery

Apply `202612270002_steadfast_tracking_cache.sql` before using this version. The service-only cache stores a sanitized carrier history and the last status lookup for an exact order, tracking code and consignment ID. An identity change discards the previous match. Delivery events never settle a payment or change stock.

Keep **delivery status** and **tracking updates** enabled. An authenticated webhook stores the checkpoint first and then asks the buyer's connected pages to refresh. No tracking data is sent over the notification stream. The stream is local to the server process. The open page also refreshes on focus and every 30 seconds while visible with active shipments. A proxy should allow streaming for `/api/account/courier-updates`.

[Steadfast status and history](https://github.com/steadfast-it/SteadFast-Laravel-Package#delivery-status-and-tracking) are checked on customer reads. The dashboard checks up to four due parcels at a time. Opening the individual order targets just that parcel. The normal interval is at least 60 seconds, increasing to a day after a final outcome and successful lookup. When offline, previously verified data remains available. A status response without a scan time never substitutes the time of the lookup for the actual delivery time.

For a manual parcel use the exact SEN order number as the merchant invoice and include the numeric consignment ID. Without the ID, SEN checks the tracking code for the latest status, but cannot safely import invoice history until the ID is linked. A matching webhook can populate a missing ID. Additional shipment checkpoints and details depend on what Steadfast supplies.

For a local check, use fictional orders only. Test an unpaid shipment in two open tabs, then replay dispatch, receipt at hub, assignment, failed attempt and successful delivery messages. Check that the counts move once, returned sales stay closed and a retry does not duplicate a scan. The source tests in `tests/steadfast-customer-timeline.test.mts` use mock carrier responses only.
