# Steadfast tracking

In Steadfast, open **Tools → API** to create a named API Key and Secret Key for SEN. Set `STEADFAST_API_KEY` and `STEADFAST_SECRET_KEY` in the SEN server environment. The server uses these values to read tracking history by merchant invoice.

After the tracking release is approved and deployed, open **Tools → Webhook** in Steadfast and set the callback to the SEN site's HTTPS address followed by `/api/webhooks/steadfast`. Generate a dedicated random token of at least 32 characters and enter the same value in Steadfast's bearer token field and the server's `STEADFAST_WEBHOOK_TOKEN` environment variable. If the panel offers an event selector, enable delivery status and tracking updates. The callback accepts POST requests and validates the Authorization header before recording updates.

In SEN, the assigned employee opens **My Work**, confirms packing using **Mark packed**, and prints or downloads the delivery challan from the task. When booking in Steadfast, use the SEN order number shown in the handoff form as the merchant invoice or reference. After Stock Out and handover, save the tracking code or official link. Include the numeric consignment ID if available. A matching webhook can fill in the ID. SEN displays its handoff and the courier updates on the customer's order page.

Use one authorized test consignment to compare the buyer's timeline with the Steadfast tracking page. For localhost testing, send sample webhook payloads to the local callback with a local-only token. Keep live keys and the production webhook token in server configuration.
